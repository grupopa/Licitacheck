using System;
using System.Collections.Generic;
using System.Linq;

namespace Licitacheck_Robot;

internal sealed record PortalCredential(
    string Portal,
    string Cnpj,
    string Usuario,
    string Senha,
    string RazaoSocial,
    string Perfil);

internal sealed record PortalBootstrapPlan(
    string LoginUrl,
    string? WorkspaceUrl,
    string LogPrefix,
    string ButtonText,
    string Notes);

internal interface IPortalMonitorAdapter
{
    string PortalName { get; }
    IReadOnlyCollection<string> Aliases { get; }
    int AutoBootstrapPriority { get; }
    bool HasMessageSupportEvidence { get; }
    PortalBootstrapPlan Plan { get; }
    bool Matches(string portalName);
    void Start(Form1 form, PortalCredential credential);
}

internal abstract class PortalMonitorAdapterBase : IPortalMonitorAdapter
{
    public abstract string PortalName { get; }
    public abstract IReadOnlyCollection<string> Aliases { get; }
    public virtual int AutoBootstrapPriority => 10;
    public virtual bool HasMessageSupportEvidence => false;
    public abstract PortalBootstrapPlan Plan { get; }

    public bool Matches(string portalName)
    {
        if (string.IsNullOrWhiteSpace(portalName))
        {
            return false;
        }

        var normalized = NormalizePortalKey(portalName);
        if (NormalizePortalKey(PortalName) == normalized)
        {
            return true;
        }

        return Aliases.Any(alias => NormalizePortalKey(alias) == normalized);
    }

    public abstract void Start(Form1 form, PortalCredential credential);

    internal static string NormalizePortalKey(string value)
    {
        return (value ?? string.Empty)
            .Trim()
            .ToUpperInvariant()
            .Replace("Á", "A")
            .Replace("Ã", "A")
            .Replace("Â", "A")
            .Replace("É", "E")
            .Replace("Ê", "E")
            .Replace("Í", "I")
            .Replace("Ó", "O")
            .Replace("Ô", "O")
            .Replace("Õ", "O")
            .Replace("Ú", "U")
            .Replace("Ç", "C");
    }
}

internal sealed class ComprasGovPortalAdapter : PortalMonitorAdapterBase
{
    public override string PortalName => "COMPRAS.GOV.BR";
    public override IReadOnlyCollection<string> Aliases => new[] { "COMPRASNET", "COMPRAS GOV", "CN" };
    public override int AutoBootstrapPriority => 100;
    public override bool HasMessageSupportEvidence => true;
    public override PortalBootstrapPlan Plan => new(
        "https://www.comprasnet.gov.br/seguro/loginPortalFornecedor.asp",
        "https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/seguro/fornecedor/compras",
        "COMPRASGOV",
        "Autenticando Gov.br...",
        "Fluxo completo já existente no monitor atual, com captura de participações e mensagens.");

    public override void Start(Form1 form, PortalCredential credential)
    {
        form.StartComprasGovPortal(credential);
    }
}

internal sealed class LicitarDigitalPortalAdapter : PortalMonitorAdapterBase
{
    public override string PortalName => "LICITAR DIGITAL";
    public override IReadOnlyCollection<string> Aliases => new[] { "LICITARDIGITAL", "LD" };
    public override int AutoBootstrapPriority => 90;
    public override PortalBootstrapPlan Plan => new(
        "https://app.licitardigital.com.br/login/",
        "https://app.licitardigital.com.br/painel",
        "LICITAR",
        "Acessando Licitar Digital...",
        "HAR confirmou OAuth2 e painel autenticado; histórico de chat ainda precisa de HAR da disputa aberta.");

    public override void Start(Form1 form, PortalCredential credential)
    {
        form.StartLicitarDigitalPortal(credential);
    }
}

internal sealed class PortalComprasPublicasAdapter : PortalMonitorAdapterBase
{
    public override string PortalName => "PORTAL DE COMPRAS PUBLICAS";
    public override IReadOnlyCollection<string> Aliases => new[]
    {
        "PORTAL DE COMPRAS PÚBLICAS",
        "COMPRAS PUBLICAS",
        "PCP",
        "PORTAL DE COMPRAS PUBLICAS LTDA"
    };
    public override int AutoBootstrapPriority => 80;
    public override bool HasMessageSupportEvidence => true;
    public override PortalBootstrapPlan Plan => new(
        "https://iam.secure.portaldecompraspublicas.com.br/realms/Portal/protocol/openid-connect/auth?client_id=aspclient&redirect_uri=https://operacao.portaldecompraspublicas.com.br/18/loginext/oAuth/&response_type=code&scope=openid",
        "https://operacao.portaldecompraspublicas.com.br/4/DashBoard/",
        "PCP",
        "Acessando Compras Públicas...",
        "HAR confirmou Keycloak/OIDC, dashboard, SessaoPublica e endpoint de chat do fornecedor.");

    public override void Start(Form1 form, PortalCredential credential)
    {
        form.StartGenericPortalNavigation(credential, Plan);
    }
}

internal sealed class BllComprasPortalAdapter : PortalMonitorAdapterBase
{
    public override string PortalName => "BLL COMPRAS";
    public override IReadOnlyCollection<string> Aliases => new[] { "BLL", "BLLCOMPRAS" };
    public override int AutoBootstrapPriority => 70;
    public override bool HasMessageSupportEvidence => true;
    public override PortalBootstrapPlan Plan => new(
        "https://bllcompras.com/Process/ProcessSearchPublic?param1=0",
        "https://bllcompras.com/Process/ProcessSearchPublic?param1=0",
        "BLL",
        "Acessando BLL Compras...",
        "Fluxo BLL público: abre ProcessSearchPublic, depois navega para o link cadastrado da compra e converte para o endpoint de mensagens.");

    public override void Start(Form1 form, PortalCredential credential)
    {
        form.StartBllComprasPortal(credential);
    }
}

internal sealed class ComprasMgPortalAdapter : PortalMonitorAdapterBase
{
    public override string PortalName => "COMPRAS MG";
    public override IReadOnlyCollection<string> Aliases => new[] { "MG", "PORTAL DE COMPRAS MG", "COMPRASMG" };
    public override int AutoBootstrapPriority => 60;
    public override PortalBootstrapPlan Plan => new(
        "https://www1.compras.mg.gov.br/n/procedimentolei14133/consulta/publico",
        "https://www1.compras.mg.gov.br/n/procedimentolei14133/consulta/publico",
        "CMG",
        "Acessando Compras MG...",
        "Fluxo simplificado: o monitor pode abrir diretamente o link manual da licitação na Lei 14.133 e, se houver hCaptcha, reaproveitar a mesma abordagem visual do Compras.gov.");

    public override void Start(Form1 form, PortalCredential credential)
    {
        form.StartComprasMgPortal(credential);
    }
}
