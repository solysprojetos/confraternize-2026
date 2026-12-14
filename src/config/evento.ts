// Dados do evento e do vídeo-convite em um só lugar.
// Para publicar o convite real basta editar este arquivo (e colocar os
// arquivos em public/convite/) — nenhuma outra parte do site precisa mudar.

export const evento = {
  nome: "Confraternização 2026",
  chamada: "Um ano de conquistas. Um encontro para celebrar.",
  endereco: "Av. Godofredo Maciel, 1179 – Maraponga, Fortaleza – CE, 60714-175",
  bairro: "Maraponga, Fortaleza – CE",
  horario: "16h30",

  // Data do evento
  data: "2026-12-19",
  dataExtenso: "Sábado, 19 de dezembro de 2026",
  diaCurto: "19",
  mesCurto: "dez",

  // Busca pelo endereço no Google Maps, usada pelo botão "Ver localização"
  mapa:
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent("Av. Godofredo Maciel, 1179 - Maraponga, Fortaleza - CE, 60714-175"),
  mapaEmbed:
    "https://www.google.com/maps?q=" +
    encodeURIComponent("Av. Godofredo Maciel, 1179 - Maraponga, Fortaleza - CE, 60714-175") +
    "&output=embed",
  waze:
    "https://www.waze.com/ul?q=" +
    encodeURIComponent("Av. Godofredo Maciel, 1179 - Maraponga, Fortaleza - CE, 60714-175") +
    "&navigate=yes",
  // Fortaleza não adota horário de verão. O deslocamento -03:00 deixa a
  // contagem correta para convidados em qualquer fuso.
  inicioIso: "2026-12-19T16:30:00-03:00",
};

/**
 * Setores das três empresas do grupo. Esta lista é o único lugar a mexer
 * para incluir, tirar ou renomear um setor — o formulário, a área de
 * inscrições e a contagem por setor saem daqui.
 *
 * Os mesmos nomes estão cadastrados no banco, na tabela convite_setores, que
 * é quem recusa um setor inventado por fora do site. Ao mexer aqui, mexa lá
 * também — é editar linha, não pede migração:
 *   INSERT INTO public.convite_setores (nome, ordem) VALUES ('Compras', 13);
 *   UPDATE public.convite_setores SET ativo = false WHERE nome = 'Marketing';
 * Um nome que exista aqui e não lá aparece na lista e é recusado no envio.
 */
/**
 * Inscrições encerradas: com true, a página mostra o aviso no lugar do botão
 * de confirmação. Encerradas de novo em 14/12 — o banco recusa inscrições
 * públicas (migração 20261214120000_encerra_e_cadastro_pelo_admin); o admin
 * ainda cadastra pessoas pela área restrita. Para reabrir, mude para false
 * aqui e libere o gatilho limita_inscricoes no banco.
 */
export const inscricoesEncerradas = true;

export const setores = ["Administrativo", "Consultor", "Gerente", "Diretoria"];

export const videoConvite = {
  // Arquivo do vídeo (MP4 H.264 recomendado). Enquanto estiver vazio, a
  // página mostra a capa de convite em preparação e a inscrição permanece
  // indisponível.
  // Ex.: src: "convite/convite-confraternizacao-2026.mp4"
  // Hoje é a Retrospectiva 2025 / "Em breve 2026" (21,6 s), que vem depois
  // do convite do casal, tocado como abertura.
  src: "convite/retrospectiva-em-breve-2026.mp4" as string,

  // Capa: um quadro do próprio vídeo.
  poster: "convite/capa-retrospectiva.jpg" as string,

  // Proporção do vídeo cadastrado (largura / altura). Vertical (720x1280),
  // como as pessoas assistem no celular.
  proporcao: 9 / 16,

  // Legendas (WebVTT). Deixe src vazio para esconder o botão de legendas.
  // Ex.: legendas: { src: "convite/convite-pt-br.vtt", idioma: "pt-BR", rotulo: "Português" }
  legendas: {
    src: "" as string,
    idioma: "pt-BR",
    rotulo: "Português",
  },

  // Fração do vídeo que precisa ter sido efetivamente reproduzida para
  // liberar a inscrição (0,95 = 95% dos segundos do vídeo).
  coberturaMinima: 0.95,
};

/**
 * Vídeo da confraternização de 2025, ainda por produzir. Enquanto src estiver
 * vazio a seção "Relembre nossa Confraternização de 2025" não aparece. Ela é
 * complementar e fica depois da localização — nunca no lugar do convite.
 */
export const videoRetrospectiva = {
  src: "" as string,
  poster: "" as string,
  proporcao: 16 / 9,
};

export const temVideoRetrospectiva = () => videoRetrospectiva.src.trim().length > 0;

/**
 * Vídeo de abertura: toca em tela cheia assim que o site abre e depois
 * some, revelando a página. Hoje é o convite gravado pelo casal (58,5 s);
 * o vídeo que libera a inscrição vem depois, na página (videoConvite). Aparece uma vez por sessão do navegador (quem
 * recarrega a página não vê de novo). Deixe src vazio para desligar.
 */
export const videoAbertura = {
  src: "convite/abertura-convite-2026.mp4" as string,
  poster: "convite/capa-convite.jpg" as string,
  titulo: "Convite 2026",
  /** Duração do vídeo em segundos, para a abertura não prender ninguém se a conexão travar. */
  duracao: 59,
};

// Caminhos relativos respeitam a base do site. Com o domínio próprio
// (confragrupos.online) a base é a raiz; a função continua aqui para o caso
// de o site voltar a ser publicado num subcaminho.
export function urlDoAsset(caminho: string): string {
  if (!caminho) return "";
  if (/^(https?:)?\/\//.test(caminho) || caminho.startsWith("data:")) return caminho;
  const base = import.meta.env.BASE_URL || "/";
  return `${base.replace(/\/$/, "")}/${caminho.replace(/^\//, "")}`;
}

export const temVideoConvite = () => videoConvite.src.trim().length > 0;
