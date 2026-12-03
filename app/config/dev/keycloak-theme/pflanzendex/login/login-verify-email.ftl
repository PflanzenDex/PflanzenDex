<#import "template.ftl" as layout>
<#import "buttons.ftl" as buttons>
<#-- PflanzenDéx (US-QS-32, F-0326, F-0330): the e-mail step of the v2 theme. One sentence carries the step, with the address (the style
     sheet lets it wrap); the resend is its own button "E-Mail erneut senden", not a link inside a sentence. The resend is
     a POST: Keycloak's VerifyEmail.processAction sends the mail again. -->
<@layout.registrationLayout; section>
<!-- template: login-verify-email.ftl -->
    <#if section = "header">
        ${msg("emailVerifyTitle")}
    <#elseif section = "form">
        <p class="instruction">
            <#if verifyEmail??>
                ${msg("emailVerifyInstruction1", verifyEmail)}
            <#else>
                ${msg("emailVerifyInstruction4", user.email)}
            </#if>
        </p>
        <#if verifyEmail??>
            <p class="instruction pdx-resend-hint">${msg("emailVerifyInstruction2")}</p>
        </#if>
        <form id="kc-verify-email-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post">
            <@buttons.actionGroup>
                <#if verifyEmail??>
                    <@buttons.button id="kc-resend" label="emailVerifyResend" type="secondary" busy="pdxBusySend"/>
                <#else>
                    <@buttons.button id="kc-send" label="emailVerifySend" busy="pdxBusySend"/>
                </#if>
                <#if isAppInitiatedAction??>
                    <@buttons.button id="kc-cancel" label="doCancel" type="secondary" name="cancel-aia" value="true"/>
                </#if>
            </@buttons.actionGroup>
        </form>
    </#if>
</@layout.registrationLayout>
