# FotoCloud

## Arrancar no seu computador
1. Instale o Node.js (versão 18 ou superior): https://nodejs.org
2. Abra um terminal nesta pasta e corra `npm install`
3. Arranque com uma palavra-passe sua (mínimo 8 caracteres):
   - Mac/Linux: `ADMIN_PASSWORD="a-sua-palavra-passe" npm start`
   - Windows (PowerShell): `$env:ADMIN_PASSWORD="a-sua-palavra-passe"; npm start`
4. Administração: http://localhost:3000/admin.html
5. Convidados: http://localhost:3000

## Usar
Crie um evento, carregue as fotos (JPG/PNG) e envie o código aos convidados.
Mantenha a página aberta enquanto as fotos são processadas.

## Pôr online
Precisa de um alojamento Node com disco persistente e HTTPS (ex.: Render, Railway ou um VPS).
Defina ADMIN_PASSWORD, DATA_DIR (a pasta no disco persistente) e TRUST_PROXY=1 (atrás de um proxy).

## Ajustes
THRESHOLD (padrão 0.5): baixe se aparecerem fotos de outras pessoas, suba se faltarem fotos.

## Privacidade (RGPD)
Os dados faciais são dados biométricos. Antes de usar com pessoas reais, informe quem é fotografado,
obtenha consentimento explícito, apague os eventos quando já não forem precisos e confirme as obrigações legais.
Limitação: quem tiver o código e uma foto de outra pessoa consegue procurar as fotos dela.

## Cópias de segurança
Tudo fica na pasta `data/`.
