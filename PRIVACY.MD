# Política de Privacidade — Social ID Finder

*Última atualização: 27 de novembro de 2026*

## Resumo

O Social ID Finder **não coleta, não armazena e não envia dados pessoais ao desenvolvedor** nem a qualquer servidor do desenvolvedor. A extensão não tem conta, login, analytics, anúncios nem rastreamento.

## O que a extensão faz

Quando você abre um perfil no Instagram, X (Twitter), TikTok, Bluesky, Reddit, GitHub ou Steam, a extensão lê o identificador público desse perfil e o exibe num card na própria página.

Para isso, ela:

- **Lê dados da própria página** que você está visitando (metadados, JSON embutido, atributos do DOM).
- **Faz consultas ao próprio serviço**, apenas quando o ID não está na página:
  - GitHub: `api.github.com/users/<usuário>`
  - Reddit: `www.reddit.com/user/<usuário>/about.json`
  - Bluesky: `public.api.bsky.app` (resolução do identificador)
  - X, TikTok, Steam e Instagram: requisições à mesma origem do site que você já está usando.

Essas consultas enviam apenas o nome de usuário do perfil que você está visualizando, que é público, ao serviço correspondente. Elas ficam sujeitas às políticas de privacidade desses serviços.

## Dados armazenados

Nenhum. Os IDs encontrados ficam apenas na memória da página enquanto ela está aberta (e num atributo temporário da página no X) e desaparecem ao fechá-la. A extensão não usa `storage`, cookies próprios nem armazenamento local.

## Compartilhamento

Nenhum dado é vendido, compartilhado ou transferido a terceiros pelo desenvolvedor.

## Permissões

A extensão pede acesso apenas aos sites citados acima e às três APIs públicas (GitHub, Reddit e Bluesky) necessárias para resolver IDs.

## Contato

Dúvidas: **[deusdomedo@protonmail.com]**
