-- Execute once in the Supabase SQL Editor for existing Kaxxa databases.
CREATE TABLE IF NOT EXISTS shopping_lists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'MERCADO',
  store TEXT,
  budget DECIMAL(15,2),
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  purchased_at TIMESTAMP WITH TIME ZONE,
  transaction_id TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE shopping_lists ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acesso do usuario as listas de compras" ON shopping_lists;
CREATE POLICY "Acesso do usuario as listas de compras" ON shopping_lists
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
