'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isAdminEmail } from '@/lib/admin';
import {
  CustomBankLogo,
  deleteCustomBankLogo,
  fetchCustomBankLogos,
  uploadCustomBankLogo,
} from '@/lib/services/bankLogos';
import { BankLogo } from '@/app/components/BankLogo';

function resizeImageToPngDataUrl(file: File, maxSize = 180): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler SVG'));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, maxSize, maxSize);
        const scale = Math.max(maxSize / img.width, maxSize / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        const x = (maxSize - w) / 2;
        const y = (maxSize - h) / 2;
        ctx.drawImage(img, x, y, w, h);
        const webp = canvas.toDataURL('image/webp', 0.85);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png', 0.88));
      };
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

export default function AdminLogosPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [logos, setLogos] = useState<CustomBankLogo[]>([]);
  const [loadingLogos, setLoadingLogos] = useState(true);

  const [name, setName] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      const email = session?.user?.email || '';
      setIsAdmin(isAdminEmail(email));
      setCheckingAuth(false);
    });

    fetchCustomBankLogos(true).then(list => {
      if (!active) return;
      setLogos(list);
      setLoadingLogos(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setFeedback(null);
    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'err', text: 'Selecione um arquivo de imagem (PNG, JPG, WebP ou SVG).' });
      return;
    }
    try {
      const dataUrl = await resizeImageToPngDataUrl(file, 180);
      setPreviewDataUrl(dataUrl);
      if (!name.trim()) {
        const cleanBase = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        if (cleanBase) {
          const pretty = cleanBase.charAt(0).toUpperCase() + cleanBase.slice(1);
          setName(pretty);
          setKeywordsInput(cleanBase.toLowerCase());
        }
      }
    } catch {
      setFeedback({ type: 'err', text: 'Não foi possível processar esta imagem.' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!name.trim()) {
      setFeedback({ type: 'err', text: 'Informe o nome do banco ou cartão (ex: Magalu).' });
      return;
    }
    if (!previewDataUrl) {
      setFeedback({ type: 'err', text: 'Selecione uma imagem antes de salvar.' });
      return;
    }

    setSubmitting(true);
    try {
      const keywords = keywordsInput
        .split(',')
        .map(k => k.trim().toLowerCase())
        .filter(Boolean);

      const res = await uploadCustomBankLogo({
        name: name.trim(),
        keywords,
        imageDataUrl: previewDataUrl,
      });

      if (res.error) {
        setFeedback({ type: 'err', text: res.error });
      } else {
        setLogos(res.logos);
        setName('');
        setKeywordsInput('');
        setPreviewDataUrl(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setFeedback({
          type: 'ok',
          text: 'Logo publicado! Todos os usuários já puxam esta imagem automaticamente.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (slug: string, label: string) => {
    if (!window.confirm(`Remover o logo "${label}" para todos os usuários?`)) return;
    setDeletingSlug(slug);
    setFeedback(null);
    try {
      const res = await deleteCustomBankLogo(slug);
      if (res.error) {
        setFeedback({ type: 'err', text: res.error });
      } else {
        setLogos(res.logos);
        setFeedback({ type: 'ok', text: `Logo "${label}" removido.` });
      }
    } finally {
      setDeletingSlug(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className="py-20 flex items-center justify-center text-xs text-[var(--kaxxa-muted)] gap-2">
        <Loader2 size={15} className="animate-spin" />
        <span>Verificando permissões...</span>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 kaxxa-card p-6 text-center space-y-3">
        <ShieldAlert size={26} className="mx-auto text-rose-500" />
        <h1 className="text-base font-medium text-[var(--kaxxa-ink)]">Acesso restrito</h1>
        <p className="text-xs text-[var(--kaxxa-muted)]">
          Esta página é exclusiva da conta administradora do Kaxxa.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Cabeçalho */}
      <header className="pt-1 border-b border-[var(--kaxxa-border)] pb-4">
        <span className="block w-6 h-[2px] rounded-full bg-[var(--kaxxa-accent)] mb-2" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-normal tracking-[-0.025em] text-[var(--kaxxa-ink)]">
              Logos de Bancos e Cartões
            </h1>
            <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
              Exclusivo Admin · Ao subir uma imagem aqui, todos os usuários do Kaxxa passam a puxar o logo automaticamente.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-medium kaxxa-accent-bg-soft">
            {logos.length} {logos.length === 1 ? 'logo global' : 'logos globais'}
          </span>
        </div>
      </header>

      {/* Grid principal: Upload à esquerda, Biblioteca à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Formulário de Upload */}
        <form onSubmit={handleSubmit} className="lg:col-span-5 kaxxa-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-[var(--kaxxa-ink)]">Subir novo logo</h2>
            <span className="text-[11px] text-[var(--kaxxa-muted)]">PNG, JPG, WebP ou SVG</span>
          </div>

          {/* Dropzone + Preview */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border border-dashed border-[var(--kaxxa-border-strong)] hover:border-[var(--kaxxa-accent)] rounded-2xl p-5 flex flex-col items-center justify-center gap-3 cursor-pointer transition-colors bg-[var(--kaxxa-surface-muted)]"
          >
            {previewDataUrl ? (
              <div className="flex flex-col items-center gap-2">
                <div className="w-16 h-16 rounded-full overflow-hidden shadow-sm">
                  <img
                    src={previewDataUrl}
                    alt="Prévia do logo"
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="text-[11px] kaxxa-accent-text font-medium">
                  Clique para trocar a imagem
                </span>
              </div>
            ) : (
              <>
                <div className="w-11 h-11 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] flex items-center justify-center text-[var(--kaxxa-muted)]">
                  <Upload size={18} strokeWidth={1.6} />
                </div>
                <div className="text-center">
                  <p className="text-xs font-medium text-[var(--kaxxa-ink)]">
                    Clique para escolher a imagem
                  </p>
                  <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                    Ajustada automaticamente para ícone circular 180×180
                  </p>
                </div>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={e => handleFileChange(e.target.files?.[0] || null)}
            />
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] mb-1">
                Nome do banco ou cartão
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Ex: Magalu, Will Bank, Amazon..."
                className="w-full px-3.5 py-2 rounded-xl text-xs bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] mb-1">
                Palavras-chave (separadas por vírgula)
              </label>
              <input
                type="text"
                value={keywordsInput}
                onChange={e => setKeywordsInput(e.target.value)}
                placeholder="Ex: magalu, magazine luiza, luiza"
                className="w-full px-3.5 py-2 rounded-xl text-xs bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]"
              />
              <p className="text-[10.5px] text-[var(--kaxxa-muted)] mt-1">
                Qualquer conta ou cartão do usuário que contenha uma dessas palavras exibirá este logo.
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`px-3 py-2 rounded-xl text-xs flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'kaxxa-accent-bg-soft'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              {feedback.type === 'ok' && <CheckCircle2 size={14} className="shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-full text-xs font-medium kaxxa-btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{submitting ? 'Publicando...' : 'Publicar logo para todos os usuários'}</span>
          </button>
        </form>

        {/* Lista de Logos Globais Publicados */}
        <section className="lg:col-span-7 kaxxa-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-[var(--kaxxa-ink)]">
              Logos publicados (ativos para todos)
            </h2>
            <span className="text-[11px] text-[var(--kaxxa-muted)]">
              Prioridade máxima sobre os padrões
            </span>
          </div>

          {loadingLogos ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--kaxxa-muted)]">
              <Loader2 size={15} className="animate-spin" />
              <span>Carregando logos...</span>
            </div>
          ) : logos.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-[var(--kaxxa-border)] rounded-2xl">
              <ImageIcon size={22} className="mx-auto text-[var(--kaxxa-muted)] opacity-60" />
              <p className="text-xs text-[var(--kaxxa-ink)] font-medium">
                Nenhum logo personalizado publicado ainda
              </p>
              <p className="text-[11px] text-[var(--kaxxa-muted)] max-w-xs mx-auto">
                Suba a imagem do Magalu ou de qualquer outro banco ao lado para ativar para todos os usuários.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {logos.map(item => (
                <div
                  key={item.slug}
                  className="p-3 rounded-2xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BankLogo name={item.name} size="md" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--kaxxa-ink)] truncate">
                        {item.name}
                      </p>
                      <p className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">
                        {item.keywords.join(', ')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingSlug === item.slug}
                    onClick={() => handleDelete(item.slug, item.name)}
                    title="Excluir logo"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                  >
                    {deletingSlug === item.slug ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
