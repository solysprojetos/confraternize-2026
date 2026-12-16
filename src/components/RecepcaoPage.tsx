import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Check,
  CircleAlert,
  LogOut,
  QrCode,
  RefreshCw,
  Search,
  Undo2,
  UserPlus,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { evento, setores as setoresPadrao } from "@/config/evento";
import { cartao, db, NOME_GRUPO, normalizar, type Grupo } from "@/components/admin/comum";

/** O que a recepção enxerga de cada pessoa: sem telefone nem e-mail. */
type Pessoa = {
  id: string;
  nome_completo: string;
  grupo: Grupo;
  setor: string | null;
  checkin_em: string | null;
  checkin_por: string | null;
  acompanhante?: string | null;
};

type Aviso =
  | { tipo: "liberada" | "repetida" | "cadastrada"; pessoa: Pessoa }
  | { tipo: "invalido"; texto: string };

type Aba = "validar" | "cadastrar";

/** Grupos de quem não tem setor: no cadastro da porta, basta o nome. */
const SEM_SETOR: Grupo[] = ["convidados", "parceiros"];

const ORDEM_GRUPOS: Grupo[] = ["convidados", "sgroup", "solys", "grupo_support", "parceiros"];
const ROTULO_GRUPO: Record<Grupo, string> = {
  ...NOME_GRUPO,
  convidados: "Convidado",
  parceiros: "Parceiro",
};

const campo =
  "h-12 w-full rounded-lg border border-border bg-card px-3.5 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/30";

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

const detalhe = (p: Pessoa) =>
  [ROTULO_GRUPO[p.grupo], p.setor, p.acompanhante && `+ acompanhante: ${p.acompanhante}`]
    .filter(Boolean)
    .join(" · ");

/** O QR code do convite traz "CONFRA2026:<id da inscrição>". */
function idDoQr(texto: string): string | null {
  const achado = /CONFRA2026:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i.exec(texto);
  return achado?.[1]?.toLowerCase() ?? null;
}

/** Câmera em tela cheia lendo QR codes, um atrás do outro. */
function LeitorQr({
  aoLer,
  aoFechar,
  aviso,
}: {
  aoLer: (texto: string) => void;
  aoFechar: () => void;
  aviso: Aviso | null;
}) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [erro, setErro] = useState("");
  const lido = useRef(aoLer);
  lido.current = aoLer;

  useEffect(() => {
    let ativo = true;
    let fluxo: MediaStream | null = null;
    let quadro = 0;
    const tela = document.createElement("canvas");
    const pincel = tela.getContext("2d", { willReadFrequently: true });
    /** Último texto lido e quando: o mesmo QR parado na frente não revalida. */
    let ultimo = "";
    let ultimoEm = 0;

    const ler = () => {
      if (!ativo) return;
      const v = video.current;
      if (v && pincel && v.readyState >= 2 && v.videoWidth > 0) {
        // Reduz o quadro: lê mais rápido e ainda sobra detalhe para o QR
        const escala = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        tela.width = Math.round(v.videoWidth * escala);
        tela.height = Math.round(v.videoHeight * escala);
        pincel.drawImage(v, 0, 0, tela.width, tela.height);
        const imagem = pincel.getImageData(0, 0, tela.width, tela.height);
        const codigo = jsQR(imagem.data, imagem.width, imagem.height, {
          inversionAttempts: "dontInvert",
        });
        const agora = Date.now();
        if (codigo?.data && (codigo.data !== ultimo || agora - ultimoEm > 4000)) {
          ultimo = codigo.data;
          ultimoEm = agora;
          lido.current(codigo.data);
        }
      }
      quadro = requestAnimationFrame(ler);
    };

    if (!navigator.mediaDevices?.getUserMedia) {
      setErro("Este navegador não libera a câmera. Use a busca por nome.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((s) => {
        if (!ativo) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        fluxo = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => {});
        }
        quadro = requestAnimationFrame(ler);
      })
      .catch(() => {
        setErro("Não foi possível abrir a câmera. Permita o uso da câmera ou busque pelo nome.");
      });

    return () => {
      ativo = false;
      cancelAnimationFrame(quadro);
      fluxo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Leitor de QR code"
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="text-sm font-semibold">Aponte para o QR code do convite</p>
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar a câmera"
          className="inline-flex size-11 items-center justify-center rounded-full bg-white/10"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={video} playsInline muted className="size-full object-cover" />
        {!erro && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 size-[min(70vw,45vh)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-white/80"
          />
        )}
        {erro && (
          <p className="absolute inset-x-6 top-1/3 text-center text-base text-white/90">{erro}</p>
        )}
      </div>
      <div className="min-h-[9.5rem] p-4" aria-live="assertive">
        {aviso ? (
          <FaixaAviso aviso={aviso} />
        ) : (
          <p className="pt-6 text-center text-sm text-white/60">
            O resultado de cada leitura aparece aqui.
          </p>
        )}
      </div>
    </div>
  );
}

function FaixaAviso({ aviso, aoDesfazer }: { aviso: Aviso; aoDesfazer?: (p: Pessoa) => void }) {
  if (aviso.tipo === "invalido") {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-red-600 px-4 py-4 text-white">
        <CircleAlert className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-lg font-semibold leading-tight">Não liberado</p>
          <p className="mt-1 text-sm text-white/90">{aviso.texto}</p>
        </div>
      </div>
    );
  }
  const { pessoa } = aviso;
  const repetida = aviso.tipo === "repetida";
  return (
    <div
      className={`flex items-start gap-3 rounded-xl px-4 py-4 ${
        repetida ? "bg-amber-400 text-black" : "bg-emerald-600 text-white"
      }`}
    >
      {repetida ? (
        <CircleAlert className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
      ) : (
        <Check className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold uppercase tracking-wide">
          {repetida
            ? `Já entrou${pessoa.checkin_em ? ` às ${hora(pessoa.checkin_em)}` : ""}`
            : aviso.tipo === "cadastrada"
              ? "Cadastrado · entrada liberada"
              : "Entrada liberada"}
        </p>
        <p className="mt-1 text-xl font-semibold leading-tight [overflow-wrap:anywhere]">
          {pessoa.nome_completo}
        </p>
        <p className="mt-0.5 text-sm opacity-90">
          {detalhe(pessoa)}
          {repetida && pessoa.checkin_por ? ` · validado por ${pessoa.checkin_por}` : ""}
        </p>
      </div>
      {aoDesfazer && !repetida && (
        <button
          type="button"
          onClick={() => aoDesfazer(pessoa)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-white/20 px-3 text-sm font-medium"
        >
          <Undo2 className="size-4" aria-hidden="true" />
          Desfazer
        </button>
      )}
    </div>
  );
}

export function RecepcaoPage() {
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loading, setLoading] = useState(false);

  /** Nome de quem está na recepção; "" enquanto confere; null = sem acesso. */
  const [quem, setQuem] = useState<string | null>("");
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [setores, setSetores] = useState<string[]>(setoresPadrao);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<Aba>("validar");
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [lendo, setLendo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  // Cadastro na porta
  const [nome, setNome] = useState("");
  const [grupo, setGrupo] = useState<Grupo>("convidados");
  const [setor, setSetor] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erroCadastro, setErroCadastro] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessionEmail(data.session?.user.email ?? null);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setSessionEmail(session?.user.email ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    const { data, error } = await db.rpc("recepcao_lista");
    if (!silencioso) setCarregando(false);
    if (error) {
      if (!silencioso) setErro("Não foi possível carregar a lista. Confira a internet.");
      return;
    }
    setErro("");
    setPessoas((data ?? []) as Pessoa[]);
  }, []);

  useEffect(() => {
    if (!sessionEmail) return;
    let ativo = true;
    setQuem("");
    void (async () => {
      const { data, error } = await db.rpc("recepcao_quem");
      if (!ativo) return;
      const nomeRecepcao = !error && typeof data === "string" ? data : null;
      setQuem(nomeRecepcao);
      if (!nomeRecepcao) return;
      void carregar();
      const { data: lista } = await db.rpc("recepcao_setores");
      if (ativo && Array.isArray(lista) && lista.length > 0) setSetores(lista as string[]);
    })();
    return () => {
      ativo = false;
    };
  }, [sessionEmail, carregar]);

  // As duas recepcionistas trabalham juntas: a lista se atualiza sozinha
  useEffect(() => {
    if (!sessionEmail || !quem) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void carregar(true);
    }, 15000);
    return () => window.clearInterval(id);
  }, [sessionEmail, quem, carregar]);

  function guardar(p: Pessoa) {
    setPessoas((atual) =>
      atual.some((x) => x.id === p.id)
        ? atual.map((x) => (x.id === p.id ? p : x))
        : [...atual, p].sort((a, b) => a.nome_completo.localeCompare(b.nome_completo)),
    );
  }

  async function validar(id: string) {
    setOcupado(id);
    const { data, error } = await db.rpc("recepcao_validar", { p_inscricao: id });
    setOcupado(null);
    if (error) {
      setAviso({
        tipo: "invalido",
        texto: "Falha ao validar. Confira a internet e tente de novo.",
      });
      return;
    }
    const r = data as (Pessoa & { encontrada: boolean; ja_validada?: boolean }) | null;
    if (!r?.encontrada) {
      setAviso({ tipo: "invalido", texto: "Convite não encontrado na lista." });
      return;
    }
    const pessoa: Pessoa = {
      id: r.id,
      nome_completo: r.nome_completo,
      grupo: r.grupo,
      setor: r.setor,
      checkin_em: r.checkin_em,
      checkin_por: r.checkin_por,
      acompanhante: r.acompanhante ?? null,
    };
    guardar(pessoa);
    setAviso({ tipo: r.ja_validada ? "repetida" : "liberada", pessoa });
  }

  /** Última entrada liberada pela câmera: o convite ainda parado na frente não vira "já entrou". */
  const recemLiberada = useRef<{ id: string; em: number } | null>(null);

  function aoLerQr(texto: string) {
    const id = idDoQr(texto);
    if (!id) {
      setAviso({
        tipo: "invalido",
        texto: "Este QR code não é de um convite da confraternização.",
      });
      return;
    }
    const recente = recemLiberada.current;
    if (recente && recente.id === id && Date.now() - recente.em < 20000) return;
    recemLiberada.current = { id, em: Date.now() };
    void validar(id);
  }

  async function desfazer(p: Pessoa) {
    if (!window.confirm(`Desfazer a entrada de ${p.nome_completo}?`)) return;
    setOcupado(p.id);
    const { error } = await db.rpc("recepcao_desfazer", { p_inscricao: p.id });
    setOcupado(null);
    if (error) {
      setErro("Não foi possível desfazer a entrada.");
      return;
    }
    guardar({ ...p, checkin_em: null, checkin_por: null });
    setAviso(null);
  }

  const precisaSetor = !SEM_SETOR.includes(grupo);

  async function cadastrar(e: React.FormEvent) {
    e.preventDefault();
    setErroCadastro("");
    const limpo = nome.trim().replace(/\s+/g, " ");
    if (limpo.length < 3) {
      setErroCadastro("Informe o nome completo.");
      return;
    }
    if (precisaSetor && !setor) {
      setErroCadastro("Escolha o setor.");
      return;
    }
    setSalvando(true);
    const { data, error } = await db.rpc("recepcao_cadastrar", {
      p_nome: limpo,
      p_grupo: grupo,
      p_setor: precisaSetor ? setor : null,
    });
    setSalvando(false);
    if (error) {
      setErroCadastro(
        error.code === "23505"
          ? "Já existe uma pessoa com esse nome na lista. Busque pelo nome para validar."
          : "Não foi possível cadastrar. Confira a internet e tente de novo.",
      );
      return;
    }
    const pessoa = data as Pessoa;
    guardar(pessoa);
    setAviso({ tipo: "cadastrada", pessoa });
    setNome("");
    setSetor("");
    setBusca("");
    setAba("validar");
    window.scrollTo({ top: 0 });
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });
    setLoading(false);
    if (error) setLoginError("E-mail ou senha incorretos.");
  }

  const entraram = useMemo(() => pessoas.filter((p) => p.checkin_em).length, [pessoas]);

  const resultado = useMemo(() => {
    const termo = normalizar(busca);
    if (termo.length < 2) return [];
    const partes = termo.split(/\s+/);
    return pessoas
      .filter((p) => {
        const alvo = normalizar(p.nome_completo);
        return partes.every((parte) => alvo.includes(parte));
      })
      .slice(0, 40);
  }, [busca, pessoas]);

  if (checking || (sessionEmail && quem === "")) {
    return (
      <main className="painel-admin flex min-h-screen items-center justify-center bg-surface">
        <p className="text-sm text-muted-foreground">Carregando...</p>
      </main>
    );
  }

  if (!sessionEmail) {
    return (
      <main className="painel-admin flex min-h-screen items-center justify-center bg-surface px-5 py-12">
        <div className="w-full max-w-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-gold-texto">
            {evento.nome}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Recepção</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Entre com o e-mail e a senha da recepção.
          </p>
          <form onSubmit={handleLogin} className="mt-8 space-y-4">
            <div>
              <label
                htmlFor="recepcao-email"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                E-mail
              </label>
              <input
                id="recepcao-email"
                type="email"
                className={campo}
                value={email}
                autoComplete="username"
                autoCapitalize="none"
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="recepcao-senha"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Senha
              </label>
              <input
                id="recepcao-senha"
                type="password"
                className={campo}
                value={senha}
                autoComplete="current-password"
                onChange={(e) => setSenha(e.target.value)}
              />
            </div>
            {loginError && <p className="text-sm text-destructive">{loginError}</p>}
            <button
              type="submit"
              disabled={loading}
              className="h-12 w-full rounded-lg bg-gold px-5 text-base font-semibold text-navy-deep transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {loading ? "Entrando..." : "Entrar"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  if (quem === null) {
    return (
      <main className="painel-admin flex min-h-screen items-center justify-center bg-surface px-5">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold text-foreground">Sem acesso à recepção</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            A conta {sessionEmail} não está liberada para a recepção.
          </p>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-medium text-foreground"
          >
            Sair
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="painel-admin min-h-screen bg-surface text-foreground">
      <header className="sticky top-0 z-20 bg-navy-deep text-primary-foreground">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
              Recepção · {quem}
            </p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums leading-tight">
              {entraram} <span className="text-sm font-normal text-primary-foreground/70">de</span>{" "}
              {pessoas.length}{" "}
              <span className="text-sm font-normal text-primary-foreground/70">entraram</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void carregar()}
            disabled={carregando}
            aria-label="Atualizar a lista"
            title="Atualizar"
            className="inline-flex size-11 items-center justify-center rounded-lg text-primary-foreground/80 hover:bg-white/10"
          >
            <RefreshCw
              className={`size-5 ${carregando ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Sair da recepção?")) void supabase.auth.signOut();
            }}
            aria-label="Sair"
            title="Sair"
            className="inline-flex size-11 items-center justify-center rounded-lg text-primary-foreground/80 hover:bg-white/10"
          >
            <LogOut className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-1 px-4 pb-3">
          {(
            [
              { chave: "validar", rotulo: "Validar entrada", icone: QrCode },
              { chave: "cadastrar", rotulo: "Nova inscrição", icone: UserPlus },
            ] as const
          ).map(({ chave, rotulo, icone: Icone }) => (
            <button
              key={chave}
              type="button"
              onClick={() => setAba(chave)}
              aria-current={aba === chave ? "page" : undefined}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${
                aba === chave
                  ? "bg-gold text-navy-deep"
                  : "bg-white/10 text-primary-foreground/80 hover:bg-white/15"
              }`}
            >
              <Icone className="size-4" aria-hidden="true" />
              {rotulo}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-5">
        {erro && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            <span>{erro}</span>
            <button type="button" onClick={() => setErro("")} aria-label="Fechar aviso">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {aba === "validar" && (
          <>
            {aviso && !lendo && (
              <div aria-live="assertive">
                <FaixaAviso aviso={aviso} aoDesfazer={desfazer} />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setAviso(null);
                setLendo(true);
              }}
              className="flex h-16 w-full items-center justify-center gap-3 rounded-xl bg-gold text-lg font-semibold text-navy-deep transition-transform active:translate-y-px"
            >
              <QrCode className="size-6" aria-hidden="true" />
              Ler QR code
            </button>

            <section className={`${cartao} p-4`}>
              <label htmlFor="recepcao-busca" className="text-sm font-semibold text-foreground">
                Ou busque pelo nome
              </label>
              <div className="relative mt-2">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="recepcao-busca"
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Nome ou sobrenome"
                  autoComplete="off"
                  className={`${campo} pl-11`}
                />
              </div>

              {normalizar(busca).length >= 2 && (
                <ul className="mt-3 divide-y divide-border">
                  {resultado.length === 0 && (
                    <li className="py-6 text-center text-sm text-muted-foreground">
                      Ninguém com esse nome na lista.
                      <button
                        type="button"
                        onClick={() => {
                          setNome(busca.trim());
                          setAba("cadastrar");
                        }}
                        className="mt-3 block w-full text-sm font-semibold text-foreground underline"
                      >
                        Fazer nova inscrição
                      </button>
                    </li>
                  )}
                  {resultado.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-medium leading-tight text-foreground [overflow-wrap:anywhere]">
                          {p.nome_completo}
                        </p>
                        <p className="mt-0.5 text-sm text-muted-foreground">{detalhe(p)}</p>
                        {p.checkin_em && (
                          <p className="mt-0.5 text-sm font-medium text-emerald-700">
                            Entrou às {hora(p.checkin_em)}
                            {p.checkin_por ? ` · ${p.checkin_por}` : ""}
                          </p>
                        )}
                      </div>
                      {p.checkin_em ? (
                        <button
                          type="button"
                          onClick={() => void desfazer(p)}
                          disabled={ocupado === p.id}
                          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium text-foreground disabled:opacity-50"
                        >
                          <Undo2 className="size-4" aria-hidden="true" />
                          Desfazer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void validar(p.id)}
                          disabled={ocupado === p.id}
                          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                        >
                          <Check className="size-4" aria-hidden="true" />
                          Validar
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        {aba === "cadastrar" && (
          <form onSubmit={cadastrar} className={`${cartao} space-y-4 p-4`}>
            <div>
              <h2 className="text-base font-semibold text-foreground">Nova inscrição na porta</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Para quem chegou sem inscrição. A entrada já fica validada.
              </p>
            </div>
            <div>
              <label
                htmlFor="recepcao-nome"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Nome completo
              </label>
              <input
                id="recepcao-nome"
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                maxLength={120}
                autoComplete="off"
                className={campo}
              />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-foreground">Quem é</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {ORDEM_GRUPOS.map((g) => (
                  <label
                    key={g}
                    className={`flex h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 text-base ${
                      grupo === g
                        ? "border-foreground bg-accent font-semibold text-foreground"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    <input
                      type="radio"
                      name="recepcao-grupo"
                      value={g}
                      checked={grupo === g}
                      onChange={() => setGrupo(g)}
                      className="size-4 accent-[var(--gold-deep)]"
                    />
                    {ROTULO_GRUPO[g]}
                  </label>
                ))}
              </div>
            </fieldset>
            {precisaSetor && (
              <div>
                <label
                  htmlFor="recepcao-setor"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Setor
                </label>
                <select
                  id="recepcao-setor"
                  value={setor}
                  onChange={(e) => setSetor(e.target.value)}
                  className={campo}
                >
                  <option value="">Escolha o setor</option>
                  {setores.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {erroCadastro && (
              <p role="alert" className="text-sm text-destructive">
                {erroCadastro}
              </p>
            )}
            <button
              type="submit"
              disabled={salvando}
              className="flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-gold text-base font-semibold text-navy-deep disabled:opacity-60"
            >
              <UserPlus className="size-5" aria-hidden="true" />
              {salvando ? "Cadastrando..." : "Cadastrar e liberar a entrada"}
            </button>
          </form>
        )}
      </main>

      {lendo && <LeitorQr aoLer={aoLerQr} aoFechar={() => setLendo(false)} aviso={aviso} />}
    </div>
  );
}
