-- Inscrição própria da Solys (link #/solys), sem vídeo, nos moldes da SGroup.
-- Cargos: Administrativo, Influenciador, Jurídico, Coordenador, Gerente,
-- Diretor e Parceiros. Só coordenador, gerente e diretor levam acompanhante.
-- Os inscritos antigos da Solys continuam na lista.

INSERT INTO public.convite_setores (nome, ordem, ativo)
VALUES ('Influenciador', 15, true)
ON CONFLICT (nome) DO UPDATE SET ativo = true;

-- O gatilho deixa passar também a inscrição da Solys e dos parceiros. A marca
-- só é ligada dentro de sgroup_inscrever e solys_inscrever.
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
  IF NEW.grupo IN ('sgroup', 'solys', 'parceiros')
     AND current_setting('confra.inscricao_sgroup', true) = '1' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;

CREATE OR REPLACE FUNCTION public.solys_inscrever(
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
  v_grupo text := 'solys';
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

  -- "Parceiros" entra na empresa Parceiros, que não tem setor; os demais
  -- entram na Solys, e o cargo "Diretor" no setor "Diretoria"
  IF p_cargo = 'Parceiros' THEN
    v_grupo := 'parceiros';
  ELSE
    v_setor := CASE p_cargo
      WHEN 'Administrativo' THEN 'Administrativo'
      WHEN 'Influenciador' THEN 'Influenciador'
      WHEN 'Jurídico' THEN 'Jurídico'
      WHEN 'Coordenador' THEN 'Coordenador'
      WHEN 'Gerente' THEN 'Gerente'
      WHEN 'Diretor' THEN 'Diretoria'
    END;
    IF v_setor IS NULL THEN
      RAISE EXCEPTION 'Selecione o seu cargo' USING ERRCODE = '22023';
    END IF;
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
  IF (SELECT count(*) FROM public.inscricoes WHERE grupo IN ('solys', 'parceiros')) >= 600 THEN
    RAISE EXCEPTION 'Inscrições encerradas' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('confra.inscricao_sgroup', '1', true);
  INSERT INTO public.inscricoes (
    id, nome_completo, telefone, email, grupo, comparecera, cargo, setor, acompanhante
  ) VALUES (
    v_id, v_nome, v_telefone, v_email, v_grupo, true,
    CASE WHEN v_grupo = 'parceiros' THEN NULL ELSE p_cargo END, v_setor, v_acompanhante
  );
  PERFORM set_config('confra.inscricao_sgroup', '', true);

  RETURN jsonb_build_object('id', v_id, 'cargo', p_cargo, 'acompanhante', v_acompanhante);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.solys_inscrever(uuid, text, text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.solys_inscrever(uuid, text, text, text, text, text) TO anon, authenticated;
