<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<#-- PflanzenDéx (US-QS-32, F-0326): the reset page of the v2 theme with a button that names its result ("Link senden", SG-COPY-02),
     the e-mail keyboard and the return key "Fertig" on its one field (F-0323), the way back as the same outline button as on the sign-up
     page, 12 px under the submit (F-0319), and the progress of the send (F-0385). The field stays empty on purpose (issue 2214, field.ftl). -->
<@layout.registrationLayout displayInfo=true displayMessage=!messagesPerField.existsError('username'); section>
    <#if section = "header">
        ${msg("emailForgotTitle")}
    <#elseif section = "form">
        <form id="kc-reset-password-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post">
            <#assign label>
                <#if !realm.loginWithEmailAllowed>${msg("username")}<#elseif !realm.registrationEmailAsUsername>${msg("usernameOrEmail")}<#else>${msg("email")}</#if>
            </#assign>
            <@field.input name="username" label=label inputmode="email" enterkeyhint="done" autofocus=true />

            <@buttons.actionGroup>
              <@buttons.button id="kc-form-buttons" label="pdxResetSend" busy="pdxBusySend"/>
              <@buttons.buttonLink href=url.loginUrl label="backToLogin"/>
            </@buttons.actionGroup>

        </form>
    <#elseif section = "info" >
        <span class="${properties.kcLoginMainFooterHelperText!}">
            <#if realm.duplicateEmailsAllowed>
                ${msg("emailInstructionUsername")}
            <#else>
                ${msg("emailInstruction")}
            </#if>
        </span>
    </#if>
</@layout.registrationLayout>
