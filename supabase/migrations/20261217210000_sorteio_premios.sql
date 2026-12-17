-- Prêmios do sorteio cadastrados pelo admin na própria tela: nome, quantidade
-- e a regra de quem concorre (empresas, setores e feminino/masculino). Lista
-- vazia em empresas ou setores quer dizer "todos".

CREATE TABLE IF NOT EXISTS public.sorteio_premios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (length(btrim(nome)) BETWEEN 2 AND 80),
  quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade BETWEEN 1 AND 500),
  empresas text[] NOT NULL DEFAULT '{}',
  setores text[] NOT NULL DEFAULT '{}',
  sexo text NOT NULL DEFAULT 'todos' CHECK (sexo IN ('todos', 'F', 'M')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sorteio_premios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sorteio_premios FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sorteio_premios TO authenticated;

DROP POLICY IF EXISTS "Somente admin gerencia premios" ON public.sorteio_premios;
CREATE POLICY "Somente admin gerencia premios"
  ON public.sorteio_premios
  FOR ALL
  TO authenticated
  USING ((auth.jwt()->>'email') = 'solysprojetos@gmail.com')
  WITH CHECK ((auth.jwt()->>'email') = 'solysprojetos@gmail.com');

-- Os três primeiros prêmios da tabela já entram cadastrados.
INSERT INTO public.sorteio_premios (nome, quantidade, empresas, setores, sexo, created_at)
SELECT * FROM (VALUES
  ('Televisor', 3, '{}'::text[], '{Administrativo}'::text[], 'todos', now()),
  ('Telefone', 2, '{}'::text[], '{Administrativo}'::text[], 'todos', now() + interval '1 second'),
  ('Relógio feminino', 5, '{}'::text[], '{Consultor,Coordenador}'::text[], 'F', now() + interval '2 seconds')
) v
WHERE NOT EXISTS (SELECT 1 FROM public.sorteio_premios);
