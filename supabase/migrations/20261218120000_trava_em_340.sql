-- Trava as inscrições pelos links (SGroup e Solys) em 340 pessoas no total,
-- somando todas as empresas. Ao chegar em 340 o link responde "Inscrições
-- encerradas". O cadastro pelo admin e o da recepção (na porta, com o limite
-- próprio) continuam passando.

CREATE OR REPLACE FUNCTION public.limita_inscricoes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (auth.jwt()->>'email') = 'solysprojetos@gmail.com' THEN
    RETURN NEW;
  END IF;
  IF public.recepcao_quem() IS NOT NULL THEN
    IF (SELECT count(*) FROM public.recepcao_log WHERE acao = 'cadastro na porta') >= 150 THEN
      RAISE EXCEPTION 'Limite de cadastros na porta atingido' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.grupo IN ('sgroup', 'solys', 'parceiros', 'convidados')
     AND current_setting('confra.inscricao_sgroup', true) = '1' THEN
    -- Uma inscrição por vez, para duas pessoas não ocuparem a última vaga
    PERFORM pg_advisory_xact_lock(hashtext('confra.trava_inscricoes'));
    IF (SELECT count(*) FROM public.inscricoes) >= 340 THEN
      RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;
