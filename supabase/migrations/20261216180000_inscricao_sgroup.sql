-- Inscrição própria da SGroup (link #/sgroup), sem vídeo.
--
-- 1) Os inscritos antigos da SGroup saem da lista (ficam guardados numa
--    tabela de cópia, que só o painel do Supabase lê).
-- 2) inscricoes ganha o nome do acompanhante.
-- 3) sgroup_inscrever: o único caminho público de inscrição que continua
--    aberto. Cargos: Consultor, Coordenador, Gerente e Diretor — só os três
--    últimos podem levar acompanhante.

-- 1) Cópia e exclusão ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inscricoes_sgroup_backup_20261216 AS
  SELECT * FROM public.inscricoes WHERE grupo = 'sgroup';

ALTER TABLE public.inscricoes_sgroup_backup_20261216 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inscricoes_sgroup_backup_20261216 FROM anon, authenticated;

DELETE FROM public.inscricoes WHERE grupo = 'sgroup';

-- 2) Acompanhante -------------------------------------------------------------
ALTER TABLE public.inscricoes ADD COLUMN IF NOT EXISTS acompanhante text;

COMMENT ON COLUMN public.inscricoes.acompanhante IS
  'Nome do acompanhante (inscrição da SGroup: só coordenador, gerente e diretor)';

-- 3) O gatilho que encerra as inscrições deixa passar a inscrição da SGroup ---
-- A marca só é ligada dentro de sgroup_inscrever e vale para a transação.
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
  IF NEW.grupo = 'sgroup' AND current_setting('confra.inscricao_sgroup', true) = '1' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;

CREATE OR REPLACE FUNCTION public.sgroup_inscrever(
  p_id uuid,
  p_nome text,
  p_telefone text,
  p_email text,
  p_cargo text,
  p_acompanhante text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text := btrim(coalesce(p_nome, ''));
  v_telefone text := btrim(coalesce(p_telefone, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_acompanhante text :=
    nullif(upper(regexp_replace(btrim(coalesce(p_acompanhante, '')), '\s+', ' ', 'g')), '');
  v_setor text;
  v_id uuid := coalesce(p_id, gen_random_uuid());
BEGIN
  IF length(v_nome) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'Informe seu nome completo' USING ERRCODE = '22023';
  END IF;
  IF length(v_telefone) NOT BETWEEN 10 AND 20 THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD' USING ERRCODE = '22023';
  END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR length(v_email) > 255 THEN
    RAISE EXCEPTION 'E-mail inválido' USING ERRCODE = '22023';
  END IF;

  -- O cargo "Diretor" entra no setor "Diretoria", que já existe no painel
  v_setor := CASE p_cargo
    WHEN 'Consultor' THEN 'Consultor'
    WHEN 'Coordenador' THEN 'Coordenador'
    WHEN 'Gerente' THEN 'Gerente'
    WHEN 'Diretor' THEN 'Diretoria'
  END;
  IF v_setor IS NULL THEN
    RAISE EXCEPTION 'Selecione o seu cargo' USING ERRCODE = '22023';
  END IF;

  IF v_acompanhante IS NOT NULL THEN
    IF p_cargo = 'Consultor' THEN
      RAISE EXCEPTION 'Consultor não leva acompanhante' USING ERRCODE = '22023';
    END IF;
    IF length(v_acompanhante) NOT BETWEEN 3 AND 120 THEN
      RAISE EXCEPTION 'Informe o nome completo do acompanhante' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.inscricoes WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'E-mail já cadastrado' USING ERRCODE = '23505';
  END IF;
  -- Teto contra abuso do link aberto
  IF (SELECT count(*) FROM public.inscricoes WHERE grupo = 'sgroup') >= 600 THEN
    RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('confra.inscricao_sgroup', '1', true);
  INSERT INTO public.inscricoes (
    id, nome_completo, telefone, email, grupo, comparecera, cargo, setor, acompanhante
  ) VALUES (
    v_id, v_nome, v_telefone, v_email, 'sgroup', true, p_cargo, v_setor, v_acompanhante
  );
  PERFORM set_config('confra.inscricao_sgroup', '', true);

  RETURN jsonb_build_object('id', v_id, 'cargo', p_cargo, 'acompanhante', v_acompanhante);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sgroup_inscrever(uuid, text, text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.sgroup_inscrever(uuid, text, text, text, text, text) TO anon, authenticated;

-- 4) A recepção vê o acompanhante --------------------------------------------
DROP FUNCTION IF EXISTS public.recepcao_lista();
CREATE FUNCTION public.recepcao_lista()
RETURNS TABLE (
  id uuid,
  nome_completo text,
  grupo text,
  setor text,
  checkin_em timestamptz,
  checkin_por text,
  acompanhante text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.recepcao_quem() IS NULL THEN
    RAISE EXCEPTION 'Acesso restrito à recepção' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT i.id, i.nome_completo, i.grupo, i.setor, i.checkin_em, i.checkin_por, i.acompanhante
    FROM public.inscricoes i
    WHERE i.comparecera IS DISTINCT FROM false
    ORDER BY i.nome_completo;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_lista() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_lista() TO authenticated;

-- Ao validar a entrada, a recepção também recebe o nome do acompanhante.
CREATE OR REPLACE FUNCTION public.recepcao_validar(p_inscricao uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quem text := public.recepcao_quem();
  v_linha public.inscricoes%ROWTYPE;
  v_ja boolean;
BEGIN
  IF v_quem IS NULL THEN
    RAISE EXCEPTION 'Acesso restrito à recepção' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_linha FROM public.inscricoes WHERE id = p_inscricao FOR UPDATE;
  IF NOT FOUND OR v_linha.comparecera IS NOT DISTINCT FROM false THEN
    RETURN jsonb_build_object('encontrada', false);
  END IF;
  v_ja := v_linha.checkin_em IS NOT NULL;
  IF NOT v_ja THEN
    UPDATE public.inscricoes
    SET checkin_em = now(), checkin_por = v_quem
    WHERE id = p_inscricao
    RETURNING * INTO v_linha;
  END IF;
  RETURN jsonb_build_object(
    'encontrada', true,
    'ja_validada', v_ja,
    'id', v_linha.id,
    'nome_completo', v_linha.nome_completo,
    'grupo', v_linha.grupo,
    'setor', v_linha.setor,
    'checkin_em', v_linha.checkin_em,
    'checkin_por', v_linha.checkin_por,
    'acompanhante', v_linha.acompanhante
  );
END;
$$;
