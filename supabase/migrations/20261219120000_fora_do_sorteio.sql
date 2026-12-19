-- Pessoas que não concorrem no sorteio, mas continuam na lista e no check-in
-- da recepção (ex.: diretoria e organização).
--
-- 1) inscricoes ganha a coluna fora_do_sorteio.
-- 2) admin_definir_fora_do_sorteio: o admin tira ou devolve alguém pela lista.

ALTER TABLE public.inscricoes
  ADD COLUMN IF NOT EXISTS fora_do_sorteio boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.admin_definir_fora_do_sorteio(
  p_inscricao uuid,
  p_fora boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (auth.jwt()->>'email') IS DISTINCT FROM 'solysprojetos@gmail.com' THEN
    RAISE EXCEPTION 'Somente o admin pode alterar' USING ERRCODE = '42501';
  END IF;
  UPDATE public.inscricoes
  SET fora_do_sorteio = coalesce(p_fora, false)
  WHERE id = p_inscricao;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inscrição não encontrada' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_definir_fora_do_sorteio(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_definir_fora_do_sorteio(uuid, boolean) TO authenticated;
