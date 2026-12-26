<#import "template.ftl" as layout>
<#import "password-commons.ftl" as passwordCommons>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<#import "password-validation.ftl" as validator>
<#-- PflanzenDéx (US-QS-32, FX-56): the password step of the v2 theme.
     F-0326: the button names its result, "Passwort sichern" (owner answer Q22).
     F-0327: the amber required-action box is not shown here (template.ftl); the title and the rule carry the step.
     F-0328: the rule stands under "Neues Passwort" before the first send; its number is the length of the realm's password policy.
     F-0329: two different passwords show their message when "Passwort bestätigen" is left, and a send with a mismatch stays on the
       page; nothing typed is cleared. After a refusal of the server (a page without this script, or a policy refusal) the focus goes to
       the confirmation. Keycloak itself returns the page without the passwords, which the theme cannot change.
     F-0331: the first password of a brand-new account, whose password is the required action of its activation (Keycloak's message
       "updatePasswordMessage"), is not asked to sign out other devices: the account has none. Every other view of the step keeps the
       question: a reset, a change the keeper started, and a view after a refusal of the server (that page has no message of the
       step any more, so a new account sees the question there too). Keycloak gives a password change that an operator forces the
       same message as a new account, so the theme cannot tell the two apart.
     F-0323: the return key says "Weiter", then "Fertig". F-0385: the send shows its progress. -->
<#assign firstPassword = message?has_content && message.summary == msg("updatePasswordMessage")>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('password','password-confirm'); section>
<!-- template: login-update-password.ftl -->
    <#if section = "header">
        ${msg("updatePasswordTitle")}
    <#elseif section = "form">
        <form id="kc-passwd-update-form" class="${properties.kcFormClass!}" action="${url.loginAction}" method="post" novalidate="novalidate">
            <@field.password name="password-new" label=msg("passwordNew") fieldName="password" autocomplete="new-password" enterkeyhint="next" autofocus=!messagesPerField.existsError('password-confirm') describedby="password-new-rule">
                <#if (passwordPolicies.length)??>
                    <div class="${properties.kcInputHelperTextItemClass}">
                        <span id="password-new-rule" class="${properties.kcInputHelperTextItemTextClass}">${msg("pdxPasswordRule", passwordPolicies.length)}</span>
                    </div>
                </#if>
            </@field.password>
            <@field.password name="password-confirm" label=msg("passwordConfirm") autocomplete="new-password" enterkeyhint="done" autofocus=messagesPerField.existsError('password-confirm') />

            <#if !firstPassword>
                <div class="${properties.kcFormGroupClass!}">
                    <@passwordCommons.logoutOtherSessions/>
                </div>
            </#if>

            <@buttons.actionGroup>
                <@buttons.button id="kc-submit" name="login" label="pdxPasswordSave" busy="pdxBusySave"/>
                <#if isAppInitiatedAction??>
                    <@buttons.button id="kc-cancel" label="doCancel" name="cancel-aia" type="secondary"/>
                </#if>
            </@buttons.actionGroup>
        </form>

        <template id="pdx-mismatch-template">
            <div class="${properties.kcFormHelperTextClass}">
                <div class="${properties.kcInputHelperTextClass}">
                    <div class="${properties.kcInputHelperTextItemClass} ${properties.kcError}" id="input-error-password-confirm">
                        <span class="${properties.kcInputErrorMessageClass}">${msg("notMatchPasswordMessage")}</span>
                    </div>
                </div>
            </div>
        </template>

        <@validator.templates/>
        <@validator.script field="password-new"/>
        <script type="module">
            const form = document.getElementById("kc-passwd-update-form");
            const first = document.getElementById("password-new");
            const second = document.getElementById("password-confirm");
            const container = document.getElementById("input-error-container-password-confirm");
            const control = second.closest(".${properties.kcInputClass?split(' ')[0]}");

            const mismatch = () => first.value !== "" && second.value !== "" && first.value !== second.value;
            function show() {
                container.replaceChildren(document.getElementById("pdx-mismatch-template").content.cloneNode(true));
                container.setAttribute("role", "alert");
                control.classList.add("${properties.kcError}");
                second.setAttribute("aria-invalid", "true");
                second.setAttribute("aria-describedby", "input-error-password-confirm");
            }
            function clear() {
                container.replaceChildren();
                container.removeAttribute("role");
                control.classList.remove("${properties.kcError}");
                second.removeAttribute("aria-invalid");
                second.removeAttribute("aria-describedby");
            }

            second.addEventListener("blur", () => (mismatch() ? show() : clear()));
            for (const field of [first, second]) field.addEventListener("input", () => { if (!mismatch()) clear(); });
            form.addEventListener("submit", (event) => {
                if (!mismatch()) return;
                event.preventDefault();
                show();
                second.focus();
            });
        </script>
    </#if>
</@layout.registrationLayout>
