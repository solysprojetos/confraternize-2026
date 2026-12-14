-- Os nomes dos inscritos ficam sempre em MAIÚSCULAS e sem espaços sobrando.
-- Vale para quem já está inscrito e, pelo gatilho, para todo cadastro ou
-- correção de nome daqui em diante (formulário, painel ou direto no banco).

CREATE OR REPLACE FUNCTION public.nome_em_maiusculas()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.nome_completo := upper(regexp_replace(btrim(NEW.nome_completo), '\s+', ' ', 'g'));
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nome_em_maiusculas() FROM anon, authenticated, public;

DROP TRIGGER IF EXISTS trg_nome_em_maiusculas ON public.inscricoes;
CREATE TRIGGER trg_nome_em_maiusculas
  BEFORE INSERT OR UPDATE OF nome_completo ON public.inscricoes
  FOR EACH ROW EXECUTE FUNCTION public.nome_em_maiusculas();

UPDATE public.inscricoes
SET nome_completo = nome_completo
WHERE nome_completo IS DISTINCT FROM upper(regexp_replace(btrim(nome_completo), '\s+', ' ', 'g'));
