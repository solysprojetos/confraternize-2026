import { useState } from "react";
import { UserPlus, X } from "lucide-react";
import { formatarTelefone } from "@/lib/telefone";
import {
  botao,
  botaoPrimario,
  cartao,
  db,
  entrada,
  GRUPOS,
  NOME_GRUPO,
  type Grupo,
} from "@/components/admin/comum";

/** Só quem é de uma das empresas do grupo tem setor e cargo. */
const EMPRESAS_COM_SETOR: Grupo[] = ["grupo_support", "sgroup", "solys"];

const rotulo = "mb-1 block text-xs font-medium text-muted-foreground";

const vazio = { nome: "", telefone: "", email: "", grupo: "solys" as Grupo, setor: "", cargo: "" };

/**
 * Cadastro manual pela área restrita. Funciona mesmo com as inscrições
 * encerradas e aceita pessoa sem e-mail (que não recebe convite nem lembrete).
 */
export function CadastrarPessoa({
  lista,
  setores,
  onCadastrada,
}: {
  lista: "principal" | "reserva";
  setores: string[];
  onCadastrada: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const temSetor = EMPRESAS_COM_SETOR.includes(form.grupo);
  const mudar = (campos: Partial<typeof vazio>) => setForm((f) => ({ ...f, ...campos }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setAviso("");
    const nome = form.nome.trim();
    if (nome.length < 3) {
      setErro("Informe o nome completo.");
      return;
    }
    setSalvando(true);
    const { error } = await db.rpc("admin_cadastrar_pessoa", {
      p_nome: nome,
      p_telefone: form.telefone.trim(),
      p_email: form.email.trim(),
      p_grupo: form.grupo,
      p_setor: temSetor ? form.setor : "",
      p_cargo: temSetor ? form.cargo.trim() : "",
      p_reserva: lista === "reserva",
    });
    setSalvando(false);
    if (error) {
      setErro(
        error.code === "23505"
          ? "Já existe uma inscrição com esse e-mail."
          : `Não foi possível cadastrar: ${error.message}`,
      );
      return;
    }
    setAviso(`${nome} foi cadastrado(a).`);
    setForm({ ...vazio, grupo: form.grupo, setor: form.setor });
    onCadastrada();
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className={`${botao} flex-1 xl:flex-none`}
      >
        <UserPlus className="size-4" aria-hidden="true" />
        Cadastrar pessoa
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-cadastro"
    >
      <form
        onSubmit={salvar}
        className={`${cartao} max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 sm:rounded-b-xl`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-cadastro" className="text-base font-semibold text-foreground">
              Cadastrar pessoa
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Entra {lista === "reserva" ? "no cadastro reserva" : "na lista principal"}, com
              presença confirmada.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAberto(false)}
            aria-label="Fechar"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="cad-nome" className={rotulo}>
              Nome completo
            </label>
            <input
              id="cad-nome"
              className={entrada}
              value={form.nome}
              onChange={(e) => mudar({ nome: e.target.value })}
              maxLength={120}
              autoFocus
              required
            />
          </div>
          <div>
            <label htmlFor="cad-telefone" className={rotulo}>
              Telefone (opcional)
            </label>
            <input
              id="cad-telefone"
              className={entrada}
              inputMode="tel"
              placeholder="(85) 99999-8888"
              value={form.telefone}
              onChange={(e) => mudar({ telefone: formatarTelefone(e.target.value) })}
            />
          </div>
          <div>
            <label htmlFor="cad-email" className={rotulo}>
              E-mail (opcional)
            </label>
            <input
              id="cad-email"
              type="email"
              className={entrada}
              value={form.email}
              onChange={(e) => mudar({ email: e.target.value })}
              maxLength={255}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cad-empresa" className={rotulo}>
              Empresa
            </label>
            <select
              id="cad-empresa"
              className={entrada}
              value={form.grupo}
              onChange={(e) => mudar({ grupo: e.target.value as Grupo })}
            >
              {GRUPOS.map((g) => (
                <option key={g} value={g}>
                  {NOME_GRUPO[g]}
                </option>
              ))}
            </select>
          </div>
          {temSetor && (
            <>
              <div>
                <label htmlFor="cad-setor" className={rotulo}>
                  Setor
                </label>
                <select
                  id="cad-setor"
                  className={entrada}
                  value={form.setor}
                  onChange={(e) => mudar({ setor: e.target.value })}
                >
                  <option value="">Sem setor</option>
                  {setores.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cad-cargo" className={rotulo}>
                  Cargo (opcional)
                </label>
                <input
                  id="cad-cargo"
                  className={entrada}
                  placeholder="Igual ao setor"
                  value={form.cargo}
                  onChange={(e) => mudar({ cargo: e.target.value })}
                  maxLength={120}
                />
              </div>
            </>
          )}
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Com e-mail, a pessoa recebe o convite no próximo envio automático. Sem e-mail, nada é
          enviado.
        </p>

        {erro && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {erro}
          </p>
        )}
        {aviso && (
          <p
            role="status"
            className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          >
            {aviso}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setAberto(false)} className={botao}>
            Fechar
          </button>
          <button type="submit" disabled={salvando} className={botaoPrimario}>
            <UserPlus className="size-4" aria-hidden="true" />
            {salvando ? "Cadastrando…" : "Cadastrar"}
          </button>
        </div>
      </form>
    </div>
  );
}
