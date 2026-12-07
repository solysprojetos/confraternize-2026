-- Reabertura das inscrições.
--
-- O gatilho volta a aceitar inscrições novas, com o teto de segurança de
-- 1500 registros. Quem se inscrever agora entra na lista principal
-- (cadastro_reserva = false); o admin continua podendo mover para a reserva.

CREATE OR REPLACE FUNCTION public.limita_inscricoes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.inscricoes) >= 1500 THEN
    RAISE EXCEPTION 'Limite de inscricoes atingido';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limita_inscricoes() FROM anon, authenticated, public;
