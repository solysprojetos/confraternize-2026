-- A inscrição da SGroup passa a aceitar também o cargo Administrativo
-- (sem acompanhante, como o Consultor).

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
    WHEN 'Administrativo' THEN 'Administrativo'
    WHEN 'Consultor' THEN 'Consultor'
    WHEN 'Coordenador' THEN 'Coordenador'
    WHEN 'Gerente' THEN 'Gerente'
    WHEN 'Diretor' THEN 'Diretoria'
  END;
  IF v_setor IS NULL THEN
    RAISE EXCEPTION 'Selecione o seu cargo' USING ERRCODE = '22023';
  END IF;

  IF v_acompanhante IS NOT NULL THEN
    IF p_cargo NOT IN ('Coordenador', 'Gerente', 'Diretor') THEN
      RAISE EXCEPTION 'Este cargo não leva acompanhante' USING ERRCODE = '22023';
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
