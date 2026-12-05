import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { isAdminEmail } from '@/lib/admin';
import type { CustomBankLogo } from '@/lib/services/bankLogos';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'bank-logos';
const MANIFEST_PATH = '_manifest.json';
const SENTINEL_ID = 'kaxxa_bank_logos_v1';
const SENTINEL_CODE = '__KAXXA_BANK_LOGOS__';

let serverCache: { logos: CustomBankLogo[]; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 20_000;

function toSlug(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

async function resolveAdminEmail(req: Request): Promise<string | null> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  let userEmail: string | null = null; // Só o token verificado identifica o admin (cabeçalhos do navegador podem ser forjados)

  if (token) {
    try {
      const client = supabaseAdmin || supabase;
      const {
        data: { user },
      } = await client.auth.getUser(token);
      if (user?.email) {
        userEmail = user.email;
      }
    } catch {}
  }

  if (!userEmail || !isAdminEmail(userEmail)) {
    return null;
  }
  return userEmail;
}

async function readLogosFromDb(): Promise<CustomBankLogo[]> {
  if (!isSupabaseConfigured()) return serverCache?.logos || [];
  const client = supabaseAdmin || supabase;
  try {
    const { data, error } = await client
      .from('coupons')
      .select('used_by')
      .eq('code', SENTINEL_CODE)
      .maybeSingle();

    if (!error && data && Array.isArray(data.used_by)) {
      return data.used_by as CustomBankLogo[];
    }
  } catch (err) {
    console.warn('[bank-logos] Fallback DB read warning:', err);
  }
  return [];
}

async function writeLogosToDb(logos: CustomBankLogo[]): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const client = supabaseAdmin || supabase;
  try {
    const { data: existing } = await client
      .from('coupons')
      .select('id')
      .eq('code', SENTINEL_CODE)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await client
        .from('coupons')
        .update({ used_by: logos, active: false })
        .eq('id', existing.id);
      if (!error) return true;
      console.error('[bank-logos] DB update error:', error);
      return false;
    }

    const { error } = await client.from('coupons').insert({
      id: SENTINEL_ID,
      code: SENTINEL_CODE,
      type: 'FIXED',
      value: 0,
      max_uses: 0,
      used_count: 0,
      used_by: logos,
      active: false,
      created_at: new Date().toISOString(),
    });
    if (!error) return true;
    console.error('[bank-logos] DB insert error:', error);
    return false;
  } catch (err) {
    console.error('[bank-logos] DB write exception:', err);
    return false;
  }
}

async function tryUploadToStorage(
  slug: string,
  mimeType: string,
  buffer: Buffer
): Promise<string | null> {
  if (!supabaseAdmin) return null;
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    const exists = Array.isArray(buckets) && buckets.some(b => b.name === BUCKET_NAME);
    if (!exists) {
      await supabaseAdmin.storage.createBucket(BUCKET_NAME, {
        public: true,
        fileSizeLimit: 2 * 1024 * 1024,
        allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/json'],
      });
    }

    const extMap: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/svg+xml': 'svg',
    };
    const ext = extMap[mimeType] || 'png';
    const filePath = `${slug}.${ext}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(filePath, buffer, {
        contentType: mimeType,
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadError) return null;

    const { data: pubData } = supabaseAdmin.storage.from(BUCKET_NAME).getPublicUrl(filePath);
    return `${pubData.publicUrl}?v=${Date.now()}`;
  } catch {
    return null;
  }
}

async function readAllLogos(): Promise<CustomBankLogo[]> {
  const dbLogos = await readLogosFromDb();
  if (dbLogos.length > 0) {
    serverCache = { logos: dbLogos, fetchedAt: Date.now() };
    return dbLogos;
  }

  // Fallback para manifest antigo no Storage, se existir
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .download(MANIFEST_PATH);
      if (!error && data) {
        const parsed = JSON.parse(await data.text());
        if (Array.isArray(parsed)) {
          serverCache = { logos: parsed as CustomBankLogo[], fetchedAt: Date.now() };
          return parsed as CustomBankLogo[];
        }
      }
    } catch {}
  }

  return serverCache?.logos || [];
}

export async function GET() {
  if (serverCache && Date.now() - serverCache.fetchedAt < CACHE_TTL_MS) {
    return NextResponse.json({ logos: serverCache.logos });
  }
  const logos = await readAllLogos();
  return NextResponse.json({ logos });
}

export async function POST(req: Request) {
  try {
    const adminEmail = await resolveAdminEmail(req);
    if (!adminEmail) {
      return NextResponse.json(
        { error: 'Apenas contas administradoras podem enviar logos de bancos e cartões.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const name = String(body?.name || '').trim();
    const imageDataUrl = String(body?.imageDataUrl || '').trim();
    const rawKeywords: string[] = Array.isArray(body?.keywords)
      ? body.keywords.map((k: unknown) => String(k || '').trim().toLowerCase()).filter(Boolean)
      : [];

    if (!name) {
      return NextResponse.json({ error: 'Informe o nome do banco ou cartão.' }, { status: 400 });
    }
    if (!imageDataUrl.startsWith('data:image/')) {
      return NextResponse.json({ error: 'Selecione uma imagem válida (PNG, JPG, WebP ou SVG).' }, { status: 400 });
    }

    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ error: 'Formato de imagem inválido.' }, { status: 400 });
    }

    const mimeType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 1_500_000) {
      return NextResponse.json({ error: 'A imagem deve ter no máximo 1,5 MB.' }, { status: 400 });
    }

    const slug = toSlug(name);
    if (!slug) {
      return NextResponse.json({ error: 'Nome inválido para gerar identificador.' }, { status: 400 });
    }

    // 1. Se Supabase Admin Storage estiver disponível, sobe lá; senão usa a imagem otimizada em DataURL
    const storageUrl = await tryUploadToStorage(slug, mimeType, buffer);
    const finalImageUrl = storageUrl || imageDataUrl;

    const keywordsSet = new Set<string>([name.toLowerCase(), slug, ...rawKeywords]);
    const currentLogos = await readAllLogos();
    const nextItem: CustomBankLogo = {
      slug,
      name,
      keywords: Array.from(keywordsSet),
      imageUrl: finalImageUrl,
      updatedAt: new Date().toISOString(),
    };

    const nextLogos = [nextItem, ...currentLogos.filter(l => l.slug !== slug)];
    serverCache = { logos: nextLogos, fetchedAt: Date.now() };

    const savedToDb = await writeLogosToDb(nextLogos);
    if (!savedToDb && isSupabaseConfigured()) {
      return NextResponse.json(
        { error: 'Não foi possível salvar no banco de dados. Tente novamente.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ logos: nextLogos, logo: nextItem });
  } catch (err) {
    console.error('[bank-logos] Erro POST:', err);
    return NextResponse.json({ error: 'Erro interno ao processar o logo.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const adminEmail = await resolveAdminEmail(req);
    if (!adminEmail) {
      return NextResponse.json(
        { error: 'Apenas contas administradoras podem excluir logos.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const slug = toSlug(searchParams.get('slug') || '');
    if (!slug) {
      return NextResponse.json({ error: 'Identificador inválido.' }, { status: 400 });
    }

    const currentLogos = await readAllLogos();
    const nextLogos = currentLogos.filter(l => l.slug !== slug);
    serverCache = { logos: nextLogos, fetchedAt: Date.now() };

    if (supabaseAdmin) {
      await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .remove([`${slug}.png`, `${slug}.jpg`, `${slug}.webp`, `${slug}.svg`])
        .catch(() => {});
    }

    await writeLogosToDb(nextLogos);
    return NextResponse.json({ logos: nextLogos });
  } catch (err) {
    console.error('[bank-logos] Erro DELETE:', err);
    return NextResponse.json({ error: 'Erro interno ao excluir logo.' }, { status: 500 });
  }
}
