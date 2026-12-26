<#import "template.ftl" as layout>
<#-- PflanzenDéx (US-QS-32, F-0385, P-09): the info page of the base theme, with the way on as the one filled action, "Zu PflanzenDéx"
     (the page "Konto aktualisiert" ended without a button or link, so the keeper had to find the app again). The link is the page
     the sign-in service was asked to return to, or else the base URL of the client (the realm sets it, "/" under the root URL). -->
<@layout.registrationLayout displayMessage=false; section>
    <#if section = "header">
        <#if messageHeader??>
            ${kcSanitize(msg("${messageHeader}"))?no_esc}
        <#else>
            ${message.summary}
        </#if>
    <#elseif section = "form">
    <div id="kc-info-message">
        <p class="instruction">${message.summary}<#if requiredActions??><#list requiredActions>: <b><#items as reqActionItem>${kcSanitize(msg("requiredAction.${reqActionItem}"))?no_esc}<#sep>, </#items></b></#list><#else></#if></p>
        <#if skipLink??>
        <#else>
            <#if pageRedirectUri?has_content>
                <a class="${properties.kcButtonPrimaryClass} ${properties.kcButtonBlockClass}" href="${pageRedirectUri}">${msg("pdxToApp")}</a>
            <#elseif actionUri?has_content>
                <a class="${properties.kcButtonPrimaryClass} ${properties.kcButtonBlockClass}" href="${actionUri}">${msg("proceedWithAction")}</a>
            <#elseif (client.baseUrl)?has_content>
                <a class="${properties.kcButtonPrimaryClass} ${properties.kcButtonBlockClass}" href="${client.baseUrl}">${msg("pdxToApp")}</a>
            </#if>
        </#if>
    </div>
    </#if>
</@layout.registrationLayout>
