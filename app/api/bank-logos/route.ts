import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { isAdminEmail } from '@/lib/admin';
import type { CustomBankLogo } from '@/lib/services/bankLogos';

export const dynamic = 'force-dynamic';

const BUCKET_NAME = 'bank-logos';
const MANIFEST_PATH = '_manifest.json';

let serverCache: { logos: CustomBankLogo[]; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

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
  let userEmail: string | null = req.headers.get('x-user-email') || null;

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

async function ensureBucketExists() {
  if (!supabaseAdmin) return false;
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
    return true;
  } catch (err) {
    console.error('[bank-logos] Erro ao verificar/criar bucket:', err);
    return false;
  }
}

async function readManifest(): Promise<CustomBankLogo[]> {
  if (!isSupabaseConfigured()) {
    return serverCache?.logos || [];
  }
  const client = supabaseAdmin || supabase;
  try {
    const { data, error } = await client.storage.from(BUCKET_NAME).download(MANIFEST_PATH);
    if (error || !data) {
      return serverCache?.logos || [];
    }
    const text = await data.text();
    const parsed = JSON.parse(text);
    const logos = Array.isArray(parsed) ? (parsed as CustomBankLogo[]) : [];
    serverCache = { logos, fetchedAt: Date.now() };
    return logos;
  } catch {
    return serverCache?.logos || [];
  }
}

async function writeManifest(logos: CustomBankLogo[]): Promise<boolean> {
  serverCache = { logos, fetchedAt: Date.now() };
  if (!supabaseAdmin) return false;
  const jsonBuffer = Buffer.from(JSON.stringify(logos, null, 2), 'utf-8');
  const { error } = await supabaseAdmin.storage.from(BUCKET_NAME).upload(MANIFEST_PATH, jsonBuffer, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '0',
  });
  if (error) {
    console.error('[bank-logos] Erro ao salvar manifest:', error);
    return false;
  }
  return true;
}

export async function GET() {
  if (serverCache && Date.now() - serverCache.fetchedAt < CACHE_TTL_MS) {
    return NextResponse.json({ logos: serverCache.logos });
  }
  const logos = await readManifest();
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

    if (!isSupabaseConfigured() || !supabaseAdmin) {
      return NextResponse.json(
        { error: 'Supabase Admin não configurado no servidor.' },
        { status: 500 }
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
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, 'base64');

    if (buffer.length > 1_500_000) {
      return NextResponse.json({ error: 'A imagem deve ter no máximo 1,5 MB.' }, { status: 400 });
    }

    const extMap: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/svg+xml': 'svg',
    };
    const ext = extMap[mimeType] || 'png';
    const slug = toSlug(name);
    if (!slug) {
      return NextResponse.json({ error: 'Nome inválido para gerar identificador.' }, { status: 400 });
    }

    const bucketReady = await ensureBucketExists();
    if (!bucketReady) {
      return NextResponse.json(
        { error: 'Não foi possível preparar o bucket de logos no Supabase Storage.' },
        { status: 500 }
      );
    }

    const filePath = `${slug}.${ext}`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(filePath, buffer, {
        contentType: mimeType,
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadError) {
      console.error('[bank-logos] Erro no upload:', uploadError);
      return NextResponse.json({ error: 'Falha ao salvar a imagem no storage.' }, { status: 500 });
    }

    const { data: pubData } = supabaseAdmin.storage.from(BUCKET_NAME).getPublicUrl(filePath);
    const nowTs = Date.now();
    const imageUrl = `${pubData.publicUrl}?v=${nowTs}`;

    const keywordsSet = new Set<string>([name.toLowerCase(), slug, ...rawKeywords]);
    const currentLogos = await readManifest();
    const nextItem: CustomBankLogo = {
      slug,
      name,
      keywords: Array.from(keywordsSet),
      imageUrl,
      updatedAt: new Date().toISOString(),
    };

    const nextLogos = [nextItem, ...currentLogos.filter(l => l.slug !== slug)];
    await writeManifest(nextLogos);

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

    const currentLogos = await readManifest();
    const nextLogos = currentLogos.filter(l => l.slug !== slug);

    if (supabaseAdmin) {
      await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .remove([`${slug}.png`, `${slug}.jpg`, `${slug}.webp`, `${slug}.svg`])
        .catch(() => {});
    }

    await writeManifest(nextLogos);
    return NextResponse.json({ logos: nextLogos });
  } catch (err) {
    console.error('[bank-logos] Erro DELETE:', err);
    return NextResponse.json({ error: 'Erro interno ao excluir logo.' }, { status: 500 });
  }
}
