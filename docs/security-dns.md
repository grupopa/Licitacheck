# Segurança de DNS e E-mail

## DMARC

O relatório Scanlei apontou que o domínio `licitacheck.com.br` possui DMARC em modo
`p=none`. DMARC não é um header HTTP e não deve ser corrigido no código da aplicação Next.js.
A alteração precisa ser feita no DNS do domínio, depois de validar o envio real de e-mails.

Antes de endurecer a política, confirme que SPF e DKIM estão corretos para todos os serviços que
enviam e-mails pelo domínio, especialmente Brevo/SMTP, provedores transacionais e eventuais caixas
corporativas.

Etapa inicial, apenas monitoramento:

```dns
_dmarc.licitacheck.com.br TXT "v=DMARC1; p=none; rua=mailto:contato@licitacheck.com.br; adkim=s; aspf=s"
```

Depois de monitorar e corrigir falhas de SPF/DKIM:

```dns
_dmarc.licitacheck.com.br TXT "v=DMARC1; p=quarantine; rua=mailto:contato@licitacheck.com.br; adkim=s; aspf=s; pct=100"
```

Etapa final, somente após validar que mensagens legítimas continuam autenticadas:

```dns
_dmarc.licitacheck.com.br TXT "v=DMARC1; p=reject; rua=mailto:contato@licitacheck.com.br; adkim=s; aspf=s; pct=100"
```

Recomendação operacional: manter a etapa `p=none` por um período de observação, revisar relatórios
agregados enviados para `contato@licitacheck.com.br` e só então avançar para `quarantine` e
`reject`.
