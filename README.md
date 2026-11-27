# Social ID Finder

Extensão de navegador que mostra o **ID permanente do perfil** que você está vendo, num card preto ao lado do nome de usuário. Clique no card para copiar.

**Redes suportadas:** Instagram · X (Twitter) · TikTok · Bluesky · Reddit · GitHub · Steam

**Navegadores:** Firefox · Microsoft Edge · Google Chrome · Brave

<img width="504" height="340" alt="image" src="https://github.com/user-attachments/assets/702a0120-7625-4c99-9d98-4833f5b51a5a" />


---

## Para que serve

Nomes de usuário (@) mudam, são trocados e apagados. O **ID numérico não muda**. Por isso, ele é o identificador usado para:

- localizar a mesma conta mesmo depois de uma troca de @;
- instruir **denúncias** e **pedidos formais a plataformas** (preservação de dados, requisições judiciais), que normalmente pedem o ID da conta e não só o @;
- pesquisa, jornalismo, moderação e investigação de fontes abertas (OSINT).

A extensão **só mostra identificadores públicos** que o próprio site já entrega ao navegador. Ela não acessa conteúdo privado, não burla controles de acesso e não revela dados que você já não conseguiria ver (o ID só fica à mostra, em vez de escondido no código da página).

## O que aparece em cada rede

| Rede | ID exibido | Como é obtido |
|---|---|---|
| **Instagram** | ID numérico | Dados da própria página; se você chegou no perfil sem recarregar, usa o endpoint web do próprio Instagram (precisa estar logado). |
| **X (Twitter)** | ID numérico (`rest_id`) | Dados que o X entrega ao navegador, lidos de forma passiva. Se falhar, lê o HTML do próprio perfil; por último, botão Seguir, JSON-LD ou URL do banner. |
| **TikTok** | ID numérico | JSON embutido na página do perfil (ou HTML do perfil). |
| **Bluesky** | DID (`did:plc:…`) | API pública do Bluesky (`resolveHandle`). O DID é o identificador permanente da conta. |
| **Reddit** | `t2_xxxxx` | `about.json` do usuário. O tooltip mostra também o valor base36 e decimal. |
| **GitHub** | ID numérico | Avatar do perfil ou API pública (`api.github.com/users/<nome>`). |
| **Steam** | SteamID64 | Dados da página ou `?xml=1`. O tooltip mostra também **SteamID2** e **SteamID3**. |

## Instalação

### Firefox 
Instale pela loja de extensões do Firefox: *(link)*.

- **Desktop:** Firefox 140 ou mais novo.
Abra o menu → **Extensões** → procure por *Social ID Finder*.

### Microsoft Edge
Instale pela loja Microsoft Edge Add-ons: *(link aqui)*.

### Chrome / Brave
Enquanto não estiver na Chrome Web Store, instale a partir do código:

1. Abra `chrome://extensions` (ou `brave://extensions`) e ative o **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação** e selecione a pasta baixada do Github.


## Como usar

1. Abra um perfil, por exemplo `https://github.com/deusdomedo`.
2. O card preto aparece perto do nome: `ID: 205893704`.
3. **Clique** para copiar o ID. O card mostra *copiado ✓* por um instante.
4. Se aparecer `ID: não encontrado`, clique no card para tentar de novo. **Passe o mouse** sobre ele para ver o diagnóstico (no X, ele mostra quais fontes foram testadas).

## Boas práticas para uso formal (denúncias, advogados, autoridades)

Ao usar o ID em um documento:

- **Confirme por uma segunda via** antes de anexar. 

## Como funciona

A extensão tem 3 partes:

| Arquivo | O que faz |
|---|---|
| `content.js` | Roda nas páginas dos sites suportados. Detecta se a URL é de um perfil, descobre o ID e desenha o card. Acompanha a navegação interna dos sites (SPA). |
| `x-hook.js` | Roda **só no X**, no contexto da página. O X guarda o ID em `<script>`s que se removem logo após executar e em respostas de rede; o hook **observa** esses dados (sem alterar requisições nem respostas) e os deixa num atributo do `<html>` para o `content.js` ler. |
| `background.js` | Faz consultas a 3 APIs públicas permitidas (GitHub, Reddit e Bluesky) que o `content.js` não consegue fazer por CORS. |

### Permissões e por quê

| Permissão | Motivo |
|---|---|
| Acesso aos sites suportados | Para mostrar o card e ler o ID na página. |
| `api.github.com`, `www.reddit.com`, `public.api.bsky.app` | Para resolver o ID quando ele não está na página. Só esses 3 endereços são acessados. |

Não há `storage`, `cookies`, `tabs`, `history` nem qualquer permissão de API do navegador.

## Privacidade

A extensão **não coleta, não armazena e não envia dados ao desenvolvedor**. Sem conta, sem analytics, sem rastreamento. Leia a [Política de Privacidade](PRIVACY.md).

## Limitações e solução de problemas

- **Sites mudam o layout.** Se o card não estiver no lugar esperado, ele cai para o modo flutuante. Para ajustar a posição, edite a função `anchor()` da rede em `content.js`.
- **Instagram:** ao navegar de um perfil para outro sem recarregar, é preciso estar logado para o ID aparecer.
- **TikTok:** o site pode pedir captcha, e aí o ID pode não ser encontrado até a verificação ser feita.
- **X:** o ID é mostrado depois que a página carrega os dados do perfil (normalmente em menos de 1–2 s). Perfis suspensos ou inexistentes mostram `não encontrado`.
- **Contas privadas ou restritas:** o ID aparece se o site o entrega ao navegador; se não, `não encontrado`.
