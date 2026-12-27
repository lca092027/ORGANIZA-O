# Minha Organização — API

Backend de autenticação e dados multiusuário, com o servidor Express servindo também o PWA da raiz do repositório. O front-end já contém a tela de login e usa a API deste mesmo domínio.

## Requisitos
- Node.js 20+
- PostgreSQL 14+

## Preparação local
1. Crie um banco PostgreSQL vazio.
2. Entre em `server/` e execute `npm install`.
3. Copie `.env.example` para `.env` e configure `DATABASE_URL` e `CSRF_SECRET` (segredo aleatório de no mínimo 32 bytes). Para desenvolvimento local, mantenha `APP_ORIGIN=http://localhost:3000`, pois o mesmo servidor entrega a interface e a API.
4. Execute `npm run migrate`.
5. Configure `ADMIN_NAME`, `ADMIN_CPF` válido e `ADMIN_PASSWORD` (16 a 128 caracteres) no ambiente do processo.
6. Execute `npm run admin:create` uma única vez.
7. Execute `npm start`, abra `http://localhost:3000` e confira `GET /api/health`.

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

A interface já possui a tela de login e sincroniza as coleções com `user_data` após autenticação. Antes do uso real, ainda é obrigatório configurar PostgreSQL e hospedagem HTTPS, criar o administrador com credenciais definidas de forma privada, testar o fluxo ponta a ponta e confirmar que os dados legados foram migrados corretamente.
