-- Reforço de segurança dos acessos do admin e da recepção.
--
-- 1) Ninguém cria conta nova no login do Supabase: só entram os e-mails do
--    admin e das recepcionistas cadastradas.
-- 2) As funções do admin deixam de ser chamáveis sem login.
-- 3) O acesso das recepcionistas vence depois do evento.
-- 4) Toda entrada validada, desfeita ou cadastrada na porta fica registrada
--    (quem, quando), e o cadastro na porta tem um teto.

-- 1) Bloqueio de contas novas -------------------------------------------------
CREATE OR REPLACE FUNCTION public.bloqueia_novas_contas()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) = 'solysprojetos@gmail.com'
     OR EXISTS (SELECT 1 FROM public.recepcionistas r WHERE r.email = lower(NEW.email)) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Cadastro de novas contas desativado' USING ERRCODE = '42501';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bloqueia_novas_contas() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bloqueia_novas_contas ON auth.users;
CREATE TRIGGER trg_bloqueia_novas_contas
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.bloqueia_novas_contas();

-- 2) Funções do admin só para quem está logado (por dentro, só o admin passa) --
REVOKE EXECUTE ON FUNCTION public.admin_criar_setor(text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_definir_reserva(uuid, boolean) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_remover_setor(text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_renomear_setor(text, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_transferir_coordenador(uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_transferir_grupo(uuid, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_transferir_setor(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_criar_setor(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_definir_reserva(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_remover_setor(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_renomear_setor(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_transferir_coordenador(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_transferir_grupo(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_transferir_setor(uuid, text) TO authenticated;

REVOKE ALL ON public.recepcionistas FROM anon;
ALTER FUNCTION public.nome_em_maiusculas() SET search_path = public;

-- 3) Acesso da recepção com validade -----------------------------------------
-- Vale até o meio-dia de domingo (20/12, horário de Fortaleza).
ALTER TABLE public.recepcionistas
  ADD COLUMN IF NOT EXISTS valido_ate timestamptz NOT NULL DEFAULT '2026-12-20T12:00:00-03:00';

CREATE OR REPLACE FUNCTION public.recepcao_quem()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN (auth.jwt()->>'email') = 'solysprojetos@gmail.com' THEN 'Organização'
    ELSE (
      SELECT r.nome FROM public.recepcionistas r
      WHERE r.email = lower(auth.jwt()->>'email') AND now() < r.valido_ate
    )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_quem() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_quem() TO authenticated;

-- 4) Registro do que a recepção faz ------------------------------------------
CREATE TABLE IF NOT EXISTS public.recepcao_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quando timestamptz NOT NULL DEFAULT now(),
  acao text NOT NULL,
  inscricao uuid,
  nome_completo text,
  quem text,
  email text
);

ALTER TABLE public.recepcao_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recepcao_log FROM anon;

DROP POLICY IF EXISTS "Somente admin le o registro da recepcao" ON public.recepcao_log;
CREATE POLICY "Somente admin le o registro da recepcao"
  ON public.recepcao_log
  FOR SELECT
  TO authenticated
  USING ((auth.jwt()->>'email') = 'solysprojetos@gmail.com');

CREATE OR REPLACE FUNCTION public.registra_checkin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acao text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.checkin_em IS NULL THEN RETURN NEW; END IF;
    v_acao := 'cadastro na porta';
  ELSIF NEW.checkin_em IS NOT DISTINCT FROM OLD.checkin_em THEN
    RETURN NEW;
  ELSIF NEW.checkin_em IS NULL THEN
    v_acao := 'entrada desfeita';
  ELSE
    v_acao := 'entrada validada';
  END IF;
  INSERT INTO public.recepcao_log (acao, inscricao, nome_completo, quem, email)
  VALUES (v_acao, NEW.id, NEW.nome_completo, public.recepcao_quem(), auth.jwt()->>'email');
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registra_checkin() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_registra_checkin ON public.inscricoes;
CREATE TRIGGER trg_registra_checkin
  AFTER INSERT OR UPDATE OF checkin_em ON public.inscricoes
  FOR EACH ROW EXECUTE FUNCTION public.registra_checkin();

-- Teto do cadastro na porta: uma conta de recepção invadida não enche a lista.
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
  RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;
