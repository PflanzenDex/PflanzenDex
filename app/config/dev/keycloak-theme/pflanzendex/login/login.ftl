<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<#import "social-providers.ftl" as identityProviders>
<#import "passkeys.ftl" as passkeys>
<#-- PflanzenDéx (US-QS-32, FX-56). The sign-in page of the v2 theme with four changes.
     F-0318: a refused sign-in shows ONE message above both fields (the base page hid it and marked the user field), with the link
     "Passwort vergessen?" right under it; no field carries the refusal, the typed user value stays, and the focus goes to the empty
     password field (Keycloak returns no password after a refusal, so the keeper types it again, but not the user name).
     F-0323: the user field asks for the e-mail keyboard, the return key says "Weiter" on it and "Fertig" on the password.
     F-0319: "Passwort vergessen?" stands on its own row under the password field, as a 44 px target (field.ftl).
     Q-157: no "Angemeldet bleiben" box (the realm has rememberMe off, and the page renders none). -->
<#assign refused = messagesPerField.existsError('username','password')>
<@layout.registrationLayout displayInfo=realm.password && realm.registrationAllowed && !registrationDisabled??; section>
<!-- template: login.ftl -->

    <#if section = "header">
        ${msg("loginAccountTitle")}
    <#elseif section = "form">
        <div id="kc-form">
          <div id="kc-form-wrapper">
            <#if realm.password>
                <#if refused && realm.resetPasswordAllowed>
                    <p class="pdx-after-message"><a class="pdx-link" id="kc-forgot-password" href="${url.loginResetCredentialsUrl}">${msg("doForgotPassword")}</a></p>
                </#if>
                <form id="kc-form-login" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post" novalidate="novalidate">
                    <#if !usernameHidden??>
                        <#assign label>
                            <#if !realm.loginWithEmailAllowed>${msg("username")}<#elseif !realm.registrationEmailAsUsername>${msg("usernameOrEmail")}<#else>${msg("email")}</#if>
                        </#assign>
                        <@field.input name="username" label=label error="" inputmode="email" enterkeyhint="next" autofocus=!refused invalid=refused describedby=refused?then("pdx-message", "")
                            autocomplete="${(enableWebAuthnConditionalUI?has_content)?then('username webauthn', 'username')}" value=login.username!'' />
                        <@field.password name="password" label=msg("password") error="" forgotPassword=realm.resetPasswordAllowed && !refused enterkeyhint="done" autofocus=refused invalid=refused describedby=refused?then("pdx-message", "") autocomplete="current-password" />
                    <#else>
                        <@field.password name="password" label=msg("password") error="" forgotPassword=realm.resetPasswordAllowed && !refused enterkeyhint="done" autofocus=true invalid=refused describedby=refused?then("pdx-message", "") autocomplete="current-password" />
                    </#if>

                    <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>/>
                    <@buttons.loginButton />
                </form>
            </#if>
            </div>
        </div>
        <@passkeys.conditionalUIData />
    <#elseif section = "socialProviders" >
        <#if realm.password && social.providers?? && social.providers?has_content>
            <@identityProviders.show social=social/>
        </#if>
    <#elseif section = "info" >
        <#if realm.password && realm.registrationAllowed && !registrationDisabled??>
            <div id="kc-registration-container">
                <div id="kc-registration">
                    <span>${msg("noAccount")} <a href="${url.registrationUrl}">${msg("doRegister")}</a></span>
                </div>
            </div>
        </#if>
    </#if>

</@layout.registrationLayout>
