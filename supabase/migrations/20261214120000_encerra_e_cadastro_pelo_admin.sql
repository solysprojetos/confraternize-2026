-- Encerra de novo as inscrições públicas e cria o cadastro manual pelo admin.
--
-- 1) O e-mail deixa de ser obrigatório: o admin pode cadastrar quem não tem.
--    (O índice único continua valendo para quem tem e-mail.)
-- 2) O banco volta a recusar inscrições novas, exceto as feitas pelo admin.
-- 3) admin_cadastrar_pessoa: inclui uma pessoa pela área restrita.

ALTER TABLE public.inscricoes ALTER COLUMN email DROP NOT NULL;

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
  RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;

CREATE OR REPLACE FUNCTION public.admin_cadastrar_pessoa(
  p_nome text,
  p_telefone text,
  p_email text,
  p_grupo text,
  p_setor text,
  p_cargo text,
  p_reserva boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text := btrim(coalesce(p_nome, ''));
  v_telefone text := btrim(coalesce(p_telefone, ''));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_setor text := nullif(btrim(coalesce(p_setor, '')), '');
  v_cargo text := nullif(btrim(coalesce(p_cargo, '')), '');
  v_id uuid;
BEGIN
  IF (auth.jwt()->>'email') IS DISTINCT FROM 'solysprojetos@gmail.com' THEN
    RAISE EXCEPTION 'Somente o admin pode cadastrar' USING ERRCODE = '42501';
  END IF;
  IF length(v_nome) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'Informe o nome completo' USING ERRCODE = '22023';
  END IF;
  IF length(v_telefone) > 30 OR length(coalesce(v_email, '')) > 255
     OR length(coalesce(v_cargo, '')) > 120 THEN
    RAISE EXCEPTION 'Dados muito longos' USING ERRCODE = '22023';
  END IF;
  IF p_grupo NOT IN ('sgroup', 'solys', 'grupo_support', 'parceiros', 'convidados') THEN
    RAISE EXCEPTION 'Empresa inválida' USING ERRCODE = '22023';
  END IF;
  IF v_setor IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.convite_setores WHERE nome = v_setor AND ativo) THEN
    RAISE EXCEPTION 'Setor inválido' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.inscricoes WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'E-mail já cadastrado' USING ERRCODE = '23505';
  END IF;

  -- Sem e-mail não há convite nem lembrete a enviar: já nasce como enviado
  -- para o robô de e-mails não pegar a inscrição.
  INSERT INTO public.inscricoes (
    nome_completo, telefone, email, grupo, setor, cargo, cadastro_reserva,
    convite_enviado, lembrete_semana_enviado, lembrete_vespera_enviado
  ) VALUES (
    v_nome, v_telefone, v_email, p_grupo, v_setor, coalesce(v_cargo, v_setor),
    coalesce(p_reserva, false),
    v_email IS NULL, v_email IS NULL, v_email IS NULL
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_cadastrar_pessoa(text, text, text, text, text, text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_cadastrar_pessoa(text, text, text, text, text, text, boolean) TO authenticated;
