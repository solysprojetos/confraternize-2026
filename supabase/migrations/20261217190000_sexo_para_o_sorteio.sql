-- Sexo de cada pessoa, para o sorteio poder filtrar feminino ou masculino.
--
-- 1) inscricoes ganha a coluna sexo ('F', 'M' ou vazio).
-- 2) Quem já está inscrito é preenchido pelo primeiro nome; nomes em que não
--    dá para saber ficam vazios, para o admin definir na lista.
-- 3) Inscrição nova herda o sexo de quem já tem o mesmo primeiro nome.
-- 4) admin_definir_sexo: o admin corrige ou define pela lista.

ALTER TABLE public.inscricoes
  ADD COLUMN IF NOT EXISTS sexo text CHECK (sexo IN ('F', 'M'));

UPDATE public.inscricoes
SET sexo = 'F'
WHERE sexo IS NULL
  AND split_part(nome_completo, ' ', 1) IN (
    'ADRIELE', 'ALANA', 'ALESSIANY', 'ALEXSANDRA', 'ALICE', 'ALIENE', 'AMANDA', 'ANA', 'ANALICE',
    'ANDREIA', 'ANDREYZA', 'ÂNGELA', 'ANNA', 'ANTONIA', 'BARBARA', 'CAMILA', 'CECILIA', 'CECÍLIA',
    'CRISLANE', 'DAIANE', 'DANIELE', 'DANIELLE', 'DÉBORA', 'EDNA', 'ELIS', 'ERIKA', 'ÉRIKA',
    'ERILENE', 'ERISHELDA', 'FÁTIMA', 'FRANCISCA', 'GABRIELE', 'GABRIELLY', 'GEISSIANE', 'GLEISSY',
    'GRACA', 'GREICE', 'HANNAH', 'IRENE', 'ISABELLE', 'ISABELLY', 'IZABELLE', 'JAMILE', 'JANINE',
    'JAQUELINE', 'JENNIFFER', 'JESSYCA', 'JULIA', 'JULIANA', 'KALINA', 'KAROLINE', 'KAYLANE',
    'KELVIA', 'KESIA', 'LARA', 'LARISSA', 'LAYANE', 'LETICIA', 'LETÍCIA', 'LIGYA', 'LILIANE',
    'LORENNA', 'LUANE', 'LUANNA', 'LUCIENE', 'MARCELIA', 'MARIA', 'MARIANA', 'MARIANNA', 'MARÍLIA',
    'MARINALVA', 'MAYARA', 'MEIRE', 'MILLENY', 'NATALIA', 'NATÁLIA', 'NATHALIA', 'NAYARA', 'PAMELA',
    'PAULA', 'RAFAELA', 'RAIANE', 'RAISSA', 'RAVENNA', 'RAYELLE', 'REJANE', 'RENATA', 'RITA',
    'ROSELY', 'SAMARA', 'SANDRA', 'SARAH', 'SILVANARA', 'SILVIA', 'STHEFFANY', 'TAMIRES', 'TATIELE',
    'THAIZ', 'THAYNARA', 'VLADIA', 'YASMIN'
  );

-- Nomes em que não dá para saber (AGLAY, GEALLE, KELIJAN, JOEDNY, OSIELY...)
-- ficam vazios.
UPDATE public.inscricoes
SET sexo = 'M'
WHERE sexo IS NULL
  AND split_part(nome_completo, ' ', 1) IN (
    'ABELARDO', 'ALDENOR', 'ALEXANDRE', 'ALISON', 'ALISSON', 'ANDERSON', 'ANDERSSON', 'ANDRÉ',
    'ANDREW', 'ANGELO', 'ANTONIO', 'ANTÔNIO', 'ARTHUR', 'BRAZ', 'BRENDO', 'BRENO', 'BRUNO',
    'CARLOS', 'CHARLES', 'DAMIAO', 'DÁRIO', 'DAVID', 'DEISIVALDO', 'DEYVISON', 'DOUGLAS',
    'DOUGLLAS', 'EDSON', 'EDUARDO', 'EMMANUEL', 'ERNANDO', 'EVANS', 'EZEQUIAS', 'FABRICIO',
    'FELIPE', 'FRANCINEUDO', 'FRANCISCO', 'GABRIEL', 'GIANLUCA', 'GILONIO', 'GUSTAVO', 'HENRIQUE',
    'HUMBERTO', 'ICARO', 'ÍCARO', 'ISAAC', 'ISRAEL', 'ÍTALO', 'IWAN', 'JAIDENILSON', 'JEANN',
    'JOÃO', 'JOHN', 'JONAS', 'JOSE', 'JOSÉ', 'JULIO', 'JÚNIOR', 'KAIRON', 'KAUAN', 'KAYAN',
    'KEVIN', 'LEANDRO', 'LÉO', 'LEONARDO', 'LEÔNIDAS', 'LUCAS', 'LUCIANO', 'LUIS', 'LUÍS', 'LUIZ',
    'MARCOS', 'MARKUS', 'MATHEUS', 'MAX', 'MICHEL', 'NATÃ', 'NEUDSON', 'NICOLAS', 'PAULO',
    'PEDRO', 'RAYMISSON', 'REGIS', 'RENAN', 'RICARDO', 'ROBERTO', 'RODRIGO', 'RONNEY', 'RUAN',
    'RUBENS', 'SAMUEL', 'TALES', 'TIAGO', 'VALTER', 'VALWENDERSON', 'WAGNER', 'WENDEL', 'WESLEY',
    'WILLIAM'
  );

CREATE OR REPLACE FUNCTION public.define_sexo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.sexo IS NULL THEN
    SELECT i.sexo INTO NEW.sexo
    FROM public.inscricoes i
    WHERE i.sexo IS NOT NULL
      AND split_part(i.nome_completo, ' ', 1) = split_part(NEW.nome_completo, ' ', 1)
    GROUP BY i.sexo
    ORDER BY count(*) DESC
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.define_sexo() FROM public, anon, authenticated;

-- O nome "z" roda depois de trg_nome_em_maiusculas, com o nome já em maiúsculas.
DROP TRIGGER IF EXISTS trg_z_define_sexo ON public.inscricoes;
CREATE TRIGGER trg_z_define_sexo
  BEFORE INSERT ON public.inscricoes
  FOR EACH ROW EXECUTE FUNCTION public.define_sexo();

CREATE OR REPLACE FUNCTION public.admin_definir_sexo(
  p_inscricao uuid,
  p_sexo text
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
  IF p_sexo IS NOT NULL AND p_sexo NOT IN ('F', 'M') THEN
    RAISE EXCEPTION 'Sexo inválido' USING ERRCODE = '22023';
  END IF;
  UPDATE public.inscricoes SET sexo = p_sexo WHERE id = p_inscricao;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inscrição não encontrada' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_definir_sexo(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_definir_sexo(uuid, text) TO authenticated;
