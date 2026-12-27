# Minha Organização — API

Backend inicial de autenticação e dados multiusuário. Ainda não está conectado ao PWA atual.

## Requisitos
- Node.js 20+
- PostgreSQL 14+

## Preparação local
1. Crie um banco PostgreSQL vazio.
2. Entre em `server/` e execute `npm install`.
3. Copie `.env.example` para `.env` e configure `DATABASE_URL`, `APP_ORIGIN` e `CSRF_SECRET` (segredo aleatório de no mínimo 32 bytes).
4. Execute `npm run migrate`.
5. Configure `ADMIN_NAME`, `ADMIN_CPF` válido e `ADMIN_PASSWORD` (16 a 128 caracteres) no ambiente do processo.
6. Execute `npm run admin:create` uma única vez.
7. Execute `npm start` e confira `GET /api/health`.

## Endpoints previstos
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/auth/csrf`
- `POST /api/auth/logout`
- `POST /api/auth/change-password`
- `GET /api/admin/users`
- `POST /api/admin/users`
- `PATCH /api/admin/users/:id/status`
- `GET /api/data`
- `PUT /api/data`

O aplicativo web ainda armazena dados no `localStorage`. Não use a API em produção nem informe que há login disponível antes da integração, da configuração de hospedagem/HTTPS e dos testes completos.
