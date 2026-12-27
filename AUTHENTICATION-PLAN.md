# Minha Organização — plano de autenticação

Esta branch será usada para desenvolver o login sem alterar a versão publicada na branch main.

## Requisitos
- Login por CPF e senha.
- Conta de administrador criada por procedimento seguro no servidor.
- Somente o administrador poderá cadastrar, bloquear e liberar usuários.
- Senhas protegidas com Argon2id.
- Sessões seguras por cookie HttpOnly e proteção CSRF.
- Dados isolados por usuário no PostgreSQL.
- Migração dos dados locais somente após validação e backup.

## Estado
A versão web atual ainda usa localStorage e não tem login. O backend, a integração da interface, a configuração do banco e a publicação ainda precisam ser concluídos e testados. Não utilize esta branch como sistema de produção antes disso.
