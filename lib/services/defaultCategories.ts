import { dbProxyBatchUpsert } from './dbSyncHelper';
import { generateUuid } from '@/lib/utils/uuid';

/**
 * Categorias sugeridas: dão um ponto de partida para quem está começando.
 * Principais com subcategorias; tudo pode ser editado ou apagado depois.
 */
export const DEFAULT_CATEGORIES: { name: string; type: 'EXPENSE' | 'INCOME'; children: string[] }[] = [
  { name: 'Moradia', type: 'EXPENSE', children: ['Aluguel', 'Condomínio', 'Energia', 'Água', 'Internet', 'Gás', 'Manutenção da casa'] },
  { name: 'Alimentação', type: 'EXPENSE', children: ['Mercado', 'Restaurante', 'Delivery', 'Padaria e lanches'] },
  { name: 'Transporte', type: 'EXPENSE', children: ['Combustível', 'App de transporte', 'Transporte público', 'Estacionamento e pedágio', 'Manutenção do veículo', 'IPVA e seguro'] },
  { name: 'Saúde', type: 'EXPENSE', children: ['Plano de saúde', 'Farmácia', 'Consultas e exames', 'Academia'] },
  { name: 'Educação', type: 'EXPENSE', children: ['Escola e faculdade', 'Cursos', 'Livros e material'] },
  { name: 'Lazer', type: 'EXPENSE', children: ['Viagens', 'Passeios e eventos', 'Hobbies'] },
  { name: 'Assinaturas e serviços', type: 'EXPENSE', children: ['Streaming', 'Celular', 'Apps e softwares', 'Tarifas bancárias'] },
  { name: 'Compras', type: 'EXPENSE', children: ['Roupas e calçados', 'Eletrônicos', 'Casa e decoração', 'Presentes'] },
  { name: 'Cuidados pessoais', type: 'EXPENSE', children: ['Salão e barbearia', 'Cosméticos e higiene'] },
  { name: 'Pets', type: 'EXPENSE', children: ['Ração e petiscos', 'Veterinário'] },
  { name: 'Filhos', type: 'EXPENSE', children: ['Escola dos filhos', 'Atividades', 'Roupas e brinquedos'] },
  { name: 'Impostos e taxas', type: 'EXPENSE', children: ['IPTU', 'Imposto de renda', 'Outras taxas'] },
  { name: 'Dívidas e empréstimos', type: 'EXPENSE', children: ['Parcela de empréstimo', 'Juros e multas'] },
  { name: 'Doações', type: 'EXPENSE', children: [] },
  { name: 'Outros gastos', type: 'EXPENSE', children: [] },
  { name: 'Salário', type: 'INCOME', children: ['Salário mensal', '13º salário', 'Férias', 'Bônus e PLR'] },
  { name: 'Renda extra', type: 'INCOME', children: ['Freelance', 'Vendas', 'Aluguel recebido'] },
  { name: 'Rendimentos', type: 'INCOME', children: ['Dividendos', 'Juros de investimentos'] },
  { name: 'Reembolsos', type: 'INCOME', children: [] },
  { name: 'Outras receitas', type: 'INCOME', children: [] },
];

const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

type ExistingCategory = { id: string; name: string; type: string; parent_id?: string | null };

/**
 * Adiciona só as sugeridas que ainda não existem (mesmo nome e tipo), sem mexer nas do usuário.
 * Devolve quantas categorias foram criadas.
 */
export async function addDefaultCategories(existing: ExistingCategory[]): Promise<number> {
  const parentKey = (name: string, type: string) => `${type}:${norm(name)}`;
  const parents = new Map<string, string>();
  existing.filter(c => !c.parent_id).forEach(c => parents.set(parentKey(c.name, c.type), c.id));
  const childKeys = new Set(existing.filter(c => c.parent_id).map(c => `${c.parent_id}:${norm(c.name)}`));

  const newParents: Record<string, any>[] = [];
  for (const p of DEFAULT_CATEGORIES) {
    const key = parentKey(p.name, p.type);
    if (parents.has(key)) continue;
    const id = generateUuid();
    parents.set(key, id);
    newParents.push({ id, name: p.name, type: p.type, parent_id: null });
  }

  const newChildren: Record<string, any>[] = [];
  for (const p of DEFAULT_CATEGORIES) {
    const parentId = parents.get(parentKey(p.name, p.type));
    if (!parentId) continue;
    for (const child of p.children) {
      if (childKeys.has(`${parentId}:${norm(child)}`)) continue;
      newChildren.push({ id: generateUuid(), name: child, type: p.type, parent_id: parentId });
    }
  }

  // Principais primeiro: as subcategorias apontam para elas.
  let created = 0;
  if (newParents.length) {
    const saved = await dbProxyBatchUpsert('categories', newParents);
    if (!saved) return 0;
    created += saved.length;
  }
  if (newChildren.length) {
    const saved = await dbProxyBatchUpsert('categories', newChildren);
    created += saved?.length || 0;
  }
  return created;
}
