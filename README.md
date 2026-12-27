# Finanças

App web (PWA) de finanças pessoais, com uma tela separada para quem tem empresa. Funciona no celular e no computador.

O repositório contém só código. Os dados ficam numa Planilha Google de quem hospeda, uma linha por pessoa, e as fotos numa pasta do Drive.

## Configurar a planilha (uma vez)

1. No Google Drive, crie uma planilha em branco.
2. *Extensões → Apps Script*. Cole o conteúdo de `apps-script/Code.gs` no lugar do código e salve.
3. Para ler o texto das fotos: no menu lateral do editor, *Serviços → + → Drive API → Adicionar*. Sem isso o app funciona, só não preenche os campos sozinho.
4. *Implantar → Nova implantação → App da Web*. Executar como **Eu**, acesso **Qualquer pessoa**. Autorize com a sua conta.
5. Copie o endereço que termina em `/exec` e coloque em `js/config.js`.
6. Recarregue a planilha: menu **Finanças → Mostrar o código de convite**. Cada pessoa usa esse código para criar o cadastro.

Depois de mudar o `Code.gs`: *Implantar → Gerenciar implantações → editar → Nova versão*.

## Publicar

*Settings → Pages → Deploy from a branch → `main` / `(root)`*. No plano gratuito do GitHub o repositório precisa ser público.

O GitHub Pages não permite hospedar serviço comercial. Para vender o app será preciso outra hospedagem e outro armazenamento (só `js/api.js` conversa com a planilha).

## Privacidade

- A senha não é gravada, apenas o hash. Depois de 5 erros o usuário espera 15 minutos.
- **Quem é dono da planilha consegue ler os dados e as fotos de todos.**
- No aparelho, a sessão e uma cópia dos dados ficam no navegador sem criptografia, e o app abre sem pedir senha até a pessoa tocar em *Sair*.
- Não há recuperação de senha. Para liberar um usuário, apague a linha dele na planilha (os dados vão junto).

## Regras de cálculo

- **Pode gastar** = dinheiro no banco e em espécie menos as contas em aberto até o próximo salário. O "por dia" divide pelo número de dias até a próxima entrada (quinzena ou salário).
- **Salário recebido**: contas até o salário seguinte, por vencimento; no mesmo dia, empréstimo primeiro e depois da maior para a menor. A que não cabe inteira fica para a quinzena.
- **Posso comprar?**: à vista, olha o dinheiro livre; no crédito, confere cada parcela contra a renda informada menos as contas daquele mês. Ganhos extras futuros não contam.
- Valores são guardados em centavos inteiros; datas no fuso de São Paulo.

## Testes

```
node --test tests/*.test.mjs
```

Os testes usam dados inventados. `tests/gas-falso.mjs` executa o `Code.gs` em memória.
