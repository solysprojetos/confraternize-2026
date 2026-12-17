-- Cada prêmio guarda se os sorteados devem ser divididos igualmente entre as
-- empresas que concorrem (ex.: 3 televisores, um para cada empresa).
ALTER TABLE public.sorteio_premios
  ADD COLUMN IF NOT EXISTS por_empresa boolean NOT NULL DEFAULT true;
