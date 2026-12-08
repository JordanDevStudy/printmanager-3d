# PrintManager 3D

Gestor para impressão 3D: estoque de filamentos no estilo **Spoolman**, impressoras com **status ao vivo** (Bambu Lab + Flashforge AD5X), histórico de impressões, **calculadora de preço/lucro**, produtos, vendas e despesas. Responsivo (funciona no celular, dá para "instalar" como app) e com tema escuro.

**Custo: R$ 0** — Vercel (site) + Supabase (banco e login), ambos no plano gratuito.

| Spoolman | PrintManager 3D |
|---|---|
| Fabricantes, filamentos, carretéis | ✅ + multicor, preço, lote, local |
| Peso restante / usado / metros | ✅ conversão g ↔ m pela densidade |
| Medir pela balança (peso bruto) | ✅ "Pesar na balança" |
| Etiquetas com QR code | ✅ 62×29 e 90×40 mm — o QR abre o carretel no celular |
| SpoolmanDB (banco de filamentos) | ✅ importação com 1 clique |
| Arquivar, exportar CSV | ✅ + backup/restauração JSON |
| Integração com impressora | ✅ Bambu (MQTT LAN) e AD5X (HTTP LAN) via ponte local |
| — | ➕ Calculadora de preço, produtos, estoque de peças, vendas, despesas, painel financeiro |

---

## 1. Banco de dados (Supabase) — 5 min

1. Crie uma conta em https://supabase.com → **New project** (região *South America (São Paulo)*). Guarde a senha do banco.
2. No projeto: **SQL Editor → New query**, cole todo o arquivo [`supabase/schema.sql`](supabase/schema.sql) e clique **Run**.
3. **Project Settings → API**: copie a **Project URL**, a chave **anon public** e (para a ponte) a **service_role**.
4. **Authentication → Sign In / Providers → Email**: para facilitar, desligue *Confirm email* (ou confirme pelo e-mail recebido).
5. Depois de criar sua conta no app, desligue **Allow new users to sign up** (Authentication → Settings) para ninguém mais se cadastrar.

> O plano gratuito do Supabase pausa o projeto após 7 dias **sem nenhum acesso**. Usando no dia a dia isso não acontece; se pausar, é só clicar em "Restore" no painel.

## 2. Publicar o site (Vercel) — 5 min

1. Crie um repositório no GitHub e envie esta pasta (o `.gitignore` já ignora `.env` e `node_modules`):
   ```powershell
   git init; git add .; git commit -m "PrintManager 3D"
   ```
   ```powershell
   git remote add origin https://github.com/SEU-USUARIO/printmanager-3d.git; git push -u origin main
   ```
2. Em https://vercel.com → **Add New → Project** → importe o repositório.
3. Em **Environment Variables** adicione:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = chave anon
4. **Deploy**. Abra o endereço `https://….vercel.app`, clique em *Criar conta* e entre.
5. No celular: abra o site → menu do navegador → **Adicionar à tela inicial**. Vira um app.

Rodar no seu PC (opcional): copie `.env.local.example` para `.env.local`, preencha e rode `npm install` e `npm run dev`.

## 3. Ponte das impressoras (status ao vivo) — opcional

As impressoras só aceitam conexão **da rede local**, então um site na nuvem não consegue falar com elas direto. A pasta [`bridge/`](bridge) é um programinha que roda em qualquer computador ligado na mesma rede (PC, notebook velho, Raspberry Pi), lê as impressoras e manda o status para o Supabase.

**Na Bambu Lab (A1/P1/X1):** tela da impressora → Configurações → Rede: ative **Modo somente LAN** e **Modo desenvolvedor** (exigido pelos firmwares a partir de 2025 para acesso de terceiros). Anote **IP**, **código de acesso** e **número de série** (Configurações → Dispositivo).
> Atenção: no modo somente LAN o app Bambu Handy / nuvem deixa de funcionar; o Bambu Studio continua enviando pela rede local.

**Na AD5X:** Configurações → Rede: ative o **modo LAN / "Somente LAN"** e anote **IP**, **SN** e o **check code** mostrado na tela.

**No app:** Impressoras → editar → marque *Integração ao vivo* e preencha os dados.

**No computador da ponte** (precisa do Node.js 20+):
```powershell
cd bridge
```
```powershell
copy .env.example .env
```
Edite o `.env` com a URL e a chave **service_role** (essa chave é secreta — fica só neste computador). Depois:
```powershell
npm install
```
```powershell
npm start
```
Para iniciar junto com o Windows: `npm i -g pm2 pm2-windows-startup`, depois `pm2 start index.js --name ponte`, `pm2 save` e `pm2-startup install`.

O que a ponte faz:
- Atualiza estado, progresso, tempo restante, temperaturas e o que está em cada slot do **AMS / IFS** a cada ~10 s.
- Quando uma impressão começa, cria um registro; quando termina (ou falha/cancela), marca como **"Revisar"**. No app você confirma os gramas usados (os carretéis vinculados aos slots já vêm sugeridos; a AD5X informa a estimativa de peso) e o estoque é descontado.
- Se algo não aparecer, rode `npm run debug` para ver a resposta crua da impressora.

## Como usar no dia a dia

1. **Configurações**: preço do kWh (conta de luz), valor da sua hora, margem e impostos.
2. **Impressoras**: valor pago, vida útil e consumo médio → entra no custo/hora.
3. **Filamentos → Importar do SpoolmanDB** (ou cadastre) e depois **Carretéis**: um por rolo físico. Imprima as etiquetas e cole nos rolos.
4. Vincule cada carretel ao **slot** do AMS/IFS em *Impressoras*.
5. **Pedidos**: crie o orçamento (produto do catálogo ou peça sob medida com gramas e tempo do fatiador), toque em **Enviar orçamento** para mandar pelo WhatsApp e avance as etapas Orçamento → Aprovado → Imprimindo → Acabamento → Enviado → Entregue. Ao marcar **Entregue**, a venda entra sozinha no Financeiro. O quadro avisa prazos atrasados e mostra a **lista de compras** de filamento para os pedidos aprovados.
6. **Calculadora**: material, tempo, mão de obra, extras, embalagem e canal (Shopee/ML/direta) → preço sugerido e lucro. **Salvar como produto**.
7. **Impressões**: confirme as que a ponte detectou (ou registre manualmente). Se escolher um produto, o consumo é preenchido e o estoque de peças aumenta.
8. **Financeiro**: registre vendas (dá baixa no estoque de peças e calcula taxas do canal) e despesas → resultado do mês.

As taxas dos marketplaces na calculadora são **aproximadas** e mudam com frequência — confira e ajuste no campo "Taxa da plataforma".

## Estrutura

```
src/app/(app)/      páginas (painel, carretéis, filamentos, impressoras, impressões, produtos, calculadora, financeiro, configurações)
src/components/     UI, formulários, calculadora
src/lib/            cálculo de preço, conversões de filamento, acesso ao banco
supabase/schema.sql tabelas + segurança (cada usuário só vê os próprios dados)
bridge/             ponte local Bambu (MQTT) + Flashforge (HTTP)
```
Stack: Next.js 14, React, Tailwind, Supabase (Postgres + Auth), Recharts.
