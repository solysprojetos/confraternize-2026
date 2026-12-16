-- Recepção do evento: as recepcionistas validam a entrada (pelo QR code do
-- convite ou pelo nome) e cadastram na hora quem chegou sem inscrição.
--
-- 1) inscricoes ganha a hora da entrada e quem validou.
-- 2) recepcionistas: e-mails que podem usar a tela da recepção (além do admin).
-- 3) Funções recepcao_*: tudo o que a tela faz. As recepcionistas não leem a
--    tabela direto — só recebem nome, empresa e setor, sem telefone nem e-mail.

ALTER TABLE public.inscricoes
  ADD COLUMN IF NOT EXISTS checkin_em timestamptz,
  ADD COLUMN IF NOT EXISTS checkin_por text;

CREATE TABLE IF NOT EXISTS public.recepcionistas (
  email text PRIMARY KEY,
  nome text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.recepcionistas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Somente admin gerencia recepcionistas" ON public.recepcionistas;
CREATE POLICY "Somente admin gerencia recepcionistas"
  ON public.recepcionistas
  FOR ALL
  TO authenticated
  USING ((auth.jwt()->>'email') = 'solysprojetos@gmail.com')
  WITH CHECK ((auth.jwt()->>'email') = 'solysprojetos@gmail.com');

-- Nome de quem está logado na recepção (admin ou recepcionista); nulo para os demais.
CREATE OR REPLACE FUNCTION public.recepcao_quem()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN (auth.jwt()->>'email') = 'solysprojetos@gmail.com' THEN 'Organização'
    ELSE (SELECT r.nome FROM public.recepcionistas r WHERE r.email = lower(auth.jwt()->>'email'))
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_quem() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_quem() TO authenticated;

-- O gatilho que encerra as inscrições passa a aceitar também a recepção.
CREATE OR REPLACE FUNCTION public.limita_inscricoes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (auth.jwt()->>'email') = 'solysprojetos@gmail.com'
     OR public.recepcao_quem() IS NOT NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;

-- Lista para a busca por nome: só quem confirmou presença.
CREATE OR REPLACE FUNCTION public.recepcao_lista()
RETURNS TABLE (
  id uuid,
  nome_completo text,
  grupo text,
  setor text,
  checkin_em timestamptz,
  checkin_por text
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
    SELECT i.id, i.nome_completo, i.grupo, i.setor, i.checkin_em, i.checkin_por
    FROM public.inscricoes i
    WHERE i.comparecera IS DISTINCT FROM false
    ORDER BY i.nome_completo;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_lista() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_lista() TO authenticated;

-- Valida a entrada. Se a pessoa já entrou, não muda nada e avisa quando foi.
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
    'checkin_por', v_linha.checkin_por
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_validar(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_validar(uuid) TO authenticated;

-- Desfaz uma entrada marcada por engano.
CREATE OR REPLACE FUNCTION public.recepcao_desfazer(p_inscricao uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.recepcao_quem() IS NULL THEN
    RAISE EXCEPTION 'Acesso restrito à recepção' USING ERRCODE = '42501';
  END IF;
  UPDATE public.inscricoes SET checkin_em = NULL, checkin_por = NULL WHERE id = p_inscricao;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_desfazer(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_desfazer(uuid) TO authenticated;

-- Inscrição feita na porta: nome e empresa + setor, ou convidado. A pessoa
-- está na entrada, então já fica com a presença validada.
CREATE OR REPLACE FUNCTION public.recepcao_cadastrar(
  p_nome text,
  p_grupo text,
  p_setor text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quem text := public.recepcao_quem();
  v_nome text := upper(regexp_replace(btrim(coalesce(p_nome, '')), '\s+', ' ', 'g'));
  v_setor text := nullif(btrim(coalesce(p_setor, '')), '');
  v_linha public.inscricoes%ROWTYPE;
BEGIN
  IF v_quem IS NULL THEN
    RAISE EXCEPTION 'Acesso restrito à recepção' USING ERRCODE = '42501';
  END IF;
  IF length(v_nome) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'Informe o nome completo' USING ERRCODE = '22023';
  END IF;
  IF p_grupo NOT IN ('sgroup', 'solys', 'grupo_support', 'parceiros', 'convidados') THEN
    RAISE EXCEPTION 'Empresa inválida' USING ERRCODE = '22023';
  END IF;
  IF p_grupo IN ('parceiros', 'convidados') THEN
    v_setor := NULL;
  ELSIF v_setor IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.convite_setores WHERE nome = v_setor AND ativo) THEN
    RAISE EXCEPTION 'Setor inválido' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.inscricoes
    WHERE nome_completo = v_nome AND comparecera IS DISTINCT FROM false
  ) THEN
    RAISE EXCEPTION 'Nome já cadastrado' USING ERRCODE = '23505';
  END IF;

  -- Sem e-mail não há convite nem lembrete a enviar
  INSERT INTO public.inscricoes (
    nome_completo, telefone, email, grupo, setor, cargo,
    convite_enviado, lembrete_semana_enviado, lembrete_vespera_enviado,
    checkin_em, checkin_por
  ) VALUES (
    v_nome, '', NULL, p_grupo, v_setor, v_setor,
    true, true, true,
    now(), v_quem
  )
  RETURNING * INTO v_linha;

  RETURN jsonb_build_object(
    'id', v_linha.id,
    'nome_completo', v_linha.nome_completo,
    'grupo', v_linha.grupo,
    'setor', v_linha.setor,
    'checkin_em', v_linha.checkin_em,
    'checkin_por', v_linha.checkin_por
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_cadastrar(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_cadastrar(text, text, text) TO authenticated;

-- Setores para o cadastro na porta (a tabela só é lida pelo admin).
CREATE OR REPLACE FUNCTION public.recepcao_setores()
RETURNS SETOF text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.recepcao_quem() IS NULL THEN
    RAISE EXCEPTION 'Acesso restrito à recepção' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT s.nome FROM public.convite_setores s WHERE s.ativo ORDER BY s.ordem;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recepcao_setores() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recepcao_setores() TO authenticated;
