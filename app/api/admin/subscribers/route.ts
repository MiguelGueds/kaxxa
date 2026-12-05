import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { isAdminEmail } from '@/lib/admin';
import { couponService } from '@/lib/services/coupons';

export const dynamic = 'force-dynamic';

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

export async function GET(req: Request) {
  try {
    const userEmail = await resolveAdminEmail(req);
    if (!userEmail) {
      return NextResponse.json({ error: 'Acesso restrito a administradores.' }, { status: 403 });
    }

    let subscriptions: any[] = [];
    const coupons = await couponService.listCoupons();

    // 1. Tenta buscar da tabela subscriptions no Supabase
    if (isSupabaseConfigured()) {
      try {
        const client = supabaseAdmin || supabase;
        const { data, error } = await client
          .from('subscriptions')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && data) {
          subscriptions = data;
        }
      } catch (err) {
        console.error('Erro ao buscar subscriptions no admin:', err);
      }
    }

    // 2. Coleta usuários que resgataram cupons (de coupons.used_by)
    const couponUsersMap = new Map<
      string,
      { email: string; couponCode: string; usedAt: string; type: string; value: number }
    >();
    for (const c of coupons) {
      if (Array.isArray(c.used_by)) {
        for (const u of c.used_by) {
          if (u.user_id) {
            couponUsersMap.set(u.user_id, {
              email: u.email || 'Usuário Kaxxa',
              couponCode: c.code,
              usedAt: u.used_at,
              type: c.type,
              value: c.value,
            });
          }
          if (u.email) {
            couponUsersMap.set(u.email.toLowerCase().trim(), {
              email: u.email,
              couponCode: c.code,
              usedAt: u.used_at,
              type: c.type,
              value: c.value,
            });
          }
        }
      }
    }

    // 3. Monta a lista consolidada de usuários indexada por e-mail
    const usersByEmail = new Map<string, any>();

    for (const sub of subscriptions) {
      let email = sub.user_email;
      if (!email) {
        if (
          sub.user_id === 'b0a91108-2b2f-4e43-86a8-260969705b7f' ||
          sub.user_id === 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'
        ) {
          email = 'miguelguedes110@gmail.com';
        } else {
          const info = couponUsersMap.get(sub.user_id);
          email = info?.email || `cliente-${sub.user_id.slice(0, 6)}@kaxxa.com`;
        }
      }

      const normEmail = email.toLowerCase().trim();
      const couponInfo = couponUsersMap.get(normEmail) || couponUsersMap.get(sub.user_id);
      const isTrial = sub.status === 'TRIAL' || Number(sub.amount || 0) === 0;
      const isRecurring = sub.payment_method === 'CREDIT_CARD';

      const existing = usersByEmail.get(normEmail);
      const subEndMs = sub.current_period_end ? new Date(sub.current_period_end).getTime() : 0;
      const existingEndMs = existing?.currentPeriodEnd ? new Date(existing.currentPeriodEnd).getTime() : -1;

      if (!existing || subEndMs > existingEndMs) {
        const periodEnd = sub.current_period_end || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const daysRemaining = Math.ceil((new Date(periodEnd).getTime() - Date.now()) / (1000 * 60 * 60 * 24));

        usersByEmail.set(normEmail, {
          id: sub.user_id,
          subscriptionId: sub.id,
          email,
          status: sub.status || 'ACTIVE',
          planType: sub.plan_type || 'MENSAL',
          paymentMethod: sub.payment_method || 'PIX',
          isRecurring,
          amount: Number(sub.amount || (isTrial ? 0 : 39.9)),
          isTrial,
          couponCode:
            couponInfo?.couponCode ||
            (sub.payment_id ? sub.payment_id.replace(/^coupon-|^cupom-/, '').toUpperCase() : null),
          discountLabel: couponInfo
            ? couponInfo.type === 'TRIAL_DAYS'
              ? `${couponInfo.value} dias grátis`
              : `${couponInfo.value}% de desconto`
            : sub.amount > 0 && sub.amount < 39.9
            ? `Desconto especial (R$ ${(39.9 - sub.amount).toFixed(2)})`
            : isTrial
            ? 'Teste / Degustação'
            : 'Nenhum',
          currentPeriodEnd: periodEnd,
          daysRemaining,
          createdAt: sub.created_at || new Date().toISOString(),
        });
      }
    }

    for (const [key, info] of Array.from(couponUsersMap.entries())) {
      const normEmail = info.email.toLowerCase().trim();
      if (!usersByEmail.has(normEmail)) {
        const periodEnd = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
        usersByEmail.set(normEmail, {
          id: key,
          email: info.email,
          status: 'TRIAL',
          planType: 'MENSAL',
          paymentMethod: 'PIX',
          isRecurring: false,
          amount: 0.0,
          isTrial: true,
          couponCode: info.couponCode,
          discountLabel: info.type === 'TRIAL_DAYS' ? `${info.value} dias degustação` : `${info.value}% off`,
          currentPeriodEnd: periodEnd,
          daysRemaining: 2,
          createdAt: info.usedAt || new Date().toISOString(),
        });
      }
    }

    const consolidatedUsers = Array.from(usersByEmail.values());

    if (!usersByEmail.has(userEmail.toLowerCase().trim())) {
      consolidatedUsers.push({
        id: 'admin-master',
        email: userEmail,
        status: 'ACTIVE',
        planType: 'ANUAL',
        paymentMethod: 'CREDIT_CARD',
        isRecurring: true,
        amount: 0.0,
        isTrial: false,
        couponCode: 'MASTER-ADMIN',
        discountLabel: 'Acesso Vitalício Admin',
        currentPeriodEnd: new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000).toISOString(),
        daysRemaining: 36500,
        createdAt: new Date().toISOString(),
      });
    }

    const totalUsers = consolidatedUsers.length;
    const activePaying = consolidatedUsers.filter((u) => u.status === 'ACTIVE' && u.amount > 0).length;
    const trialUsers = consolidatedUsers.filter((u) => u.isTrial || u.status === 'TRIAL').length;
    const mrr = consolidatedUsers
      .filter((u) => u.status === 'ACTIVE')
      .reduce((acc, u) => acc + (u.amount || 0), 0);

    return NextResponse.json({
      success: true,
      metrics: {
        totalUsers,
        activePaying,
        trialUsers,
        mrr,
      },
      users: consolidatedUsers,
    });
  } catch (err: any) {
    console.error('Erro no endpoint admin/subscribers:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao listar usuários' }, { status: 500 });
  }
}

/**
 * POST /api/admin/subscribers
 * Cria um usuário de teste com e-mail, senha e prazo em dias diretamente pelo painel Admin.
 */
export async function POST(req: Request) {
  try {
    const adminEmail = await resolveAdminEmail(req);
    if (!adminEmail) {
      return NextResponse.json({ error: 'Acesso restrito a administradores.' }, { status: 403 });
    }

    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY não configurada no servidor. Cadastre a chave secreta do Supabase (Project Settings → API Keys → secret) nas variáveis de ambiente da hospedagem e faça um novo deploy. Em ambiente local, reinicie o npm run dev após editar o .env.local.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    const name = String(body.name || email.split('@')[0] || 'Usuário Teste').trim();
    const trialDays = Math.max(1, Math.min(3650, Math.round(Number(body.trialDays || 7))));

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: 'A senha precisa ter no mínimo 6 caracteres.' }, { status: 400 });
    }

    let targetUserId: string | null = null;
    let alreadyExisted = false;

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: name,
        name,
      },
    });

    if (createErr) {
      // Se já existe no Auth, localiza o usuário para liberar o período de teste
      const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const existingAuth = listed?.users?.find((u) => u.email?.toLowerCase() === email);
      if (existingAuth) {
        targetUserId = existingAuth.id;
        alreadyExisted = true;
      } else {
        return NextResponse.json(
          { error: createErr.message || 'Não foi possível criar o usuário no Supabase Auth.' },
          { status: 400 }
        );
      }
    } else {
      targetUserId = created.user?.id || null;
    }

    if (!targetUserId) {
      return NextResponse.json({ error: 'Falha ao obter ID do usuário criado.' }, { status: 500 });
    }

    const currentPeriodEnd = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000).toISOString();

    // Verifica se já existe linha em subscriptions para atualizar ou criar
    const { data: existingSub } = await supabaseAdmin
      .from('subscriptions')
      .select('id')
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingSub?.id) {
      const { error: updErr } = await supabaseAdmin
        .from('subscriptions')
        .update({
          user_email: email,
          status: 'TRIAL',
          plan_type: 'MENSAL',
          payment_method: 'PIX',
          amount: 0,
          payment_id: `admin-teste-${trialDays}d`,
          current_period_end: currentPeriodEnd,
        })
        .eq('id', existingSub.id);

      if (updErr) {
        console.error('Erro ao atualizar assinatura de teste:', updErr);
      }
    } else {
      const { error: insErr } = await supabaseAdmin.from('subscriptions').insert({
        user_id: targetUserId,
        user_email: email,
        status: 'TRIAL',
        plan_type: 'MENSAL',
        payment_method: 'PIX',
        amount: 0,
        payment_id: `admin-teste-${trialDays}d`,
        current_period_end: currentPeriodEnd,
      });

      if (insErr) {
        console.error('Erro ao inserir assinatura de teste:', insErr);
        return NextResponse.json(
          { error: `Usuário criado no Auth, mas houve erro ao gravar assinatura: ${insErr.message}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      alreadyExisted,
      user: {
        id: targetUserId,
        name,
        email,
        trialDays,
        currentPeriodEnd,
      },
    });
  } catch (err: any) {
    console.error('Erro ao criar usuário de teste:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao criar usuário.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/subscribers
 * Aumenta ou diminui o tempo (dias) do usuário de teste / assinatura no Supabase.
 */
export async function PATCH(req: Request) {
  try {
    const adminEmail = await resolveAdminEmail(req);
    if (!adminEmail) {
      return NextResponse.json({ error: 'Acesso restrito a administradores.' }, { status: 403 });
    }

    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY não configurada no servidor. Cadastre a chave secreta do Supabase (Project Settings → API Keys → secret) nas variáveis de ambiente da hospedagem e faça um novo deploy. Em ambiente local, reinicie o npm run dev após editar o .env.local.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const userId = body.userId ? String(body.userId) : '';
    const email = String(body.email || '').trim().toLowerCase();
    const deltaDays = typeof body.deltaDays === 'number' ? body.deltaDays : undefined;
    const setDaysFromNow = typeof body.setDaysFromNow === 'number' ? body.setDaysFromNow : undefined;

    if (!userId && !email) {
      return NextResponse.json({ error: 'Informe userId ou email do usuário.' }, { status: 400 });
    }
    if (deltaDays === undefined && setDaysFromNow === undefined) {
      return NextResponse.json({ error: 'Informe deltaDays ou setDaysFromNow.' }, { status: 400 });
    }

    // Busca registro mais recente na tabela subscriptions
    let existingSub: any = null;
    if (userId && userId !== 'admin-master') {
      const { data } = await supabaseAdmin
        .from('subscriptions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingSub = data;
    }

    if (!existingSub && email) {
      const { data } = await supabaseAdmin
        .from('subscriptions')
        .select('*')
        .ilike('user_email', email)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingSub = data;
    }

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    let nextEndMs = nowMs;

    if (setDaysFromNow !== undefined) {
      nextEndMs = nowMs + Math.round(setDaysFromNow) * dayMs;
    } else if (deltaDays !== undefined) {
      const existingEndMs = existingSub?.current_period_end
        ? new Date(existingSub.current_period_end).getTime()
        : nowMs;
      const baseMs = deltaDays > 0 ? Math.max(existingEndMs, nowMs) : existingEndMs;
      nextEndMs = baseMs + Math.round(deltaDays) * dayMs;
    }

    const nextEndIso = new Date(nextEndMs).toISOString();
    const daysRemaining = Math.ceil((nextEndMs - nowMs) / dayMs);
    const isPaying = Number(existingSub?.amount || 0) > 0;
    const nextStatus = nextEndMs > nowMs ? (isPaying ? 'ACTIVE' : 'TRIAL') : 'INACTIVE';

    if (existingSub?.id) {
      const { error: updErr } = await supabaseAdmin
        .from('subscriptions')
        .update({
          current_period_end: nextEndIso,
          status: nextStatus,
        })
        .eq('id', existingSub.id);

      if (updErr) {
        return NextResponse.json({ error: updErr.message || 'Erro ao atualizar prazo.' }, { status: 500 });
      }
    } else {
      // Se não havia linha em subscriptions, tenta resolver user_id real no Auth
      let resolvedUserId = userId;
      if ((!resolvedUserId || !resolvedUserId.includes('-')) && email) {
        const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const found = listed?.users?.find((u) => u.email?.toLowerCase() === email);
        if (found) resolvedUserId = found.id;
      }

      const { error: insErr } = await supabaseAdmin.from('subscriptions').insert({
        user_id: resolvedUserId || email,
        user_email: email,
        status: nextStatus,
        plan_type: 'MENSAL',
        payment_method: 'PIX',
        amount: 0,
        payment_id: 'admin-ajuste',
        current_period_end: nextEndIso,
      });

      if (insErr) {
        return NextResponse.json({ error: insErr.message || 'Erro ao gravar novo prazo.' }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      currentPeriodEnd: nextEndIso,
      daysRemaining,
      status: nextStatus,
    });
  } catch (err: any) {
    console.error('Erro ao ajustar prazo do usuário:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao ajustar prazo.' }, { status: 500 });
  }
}
