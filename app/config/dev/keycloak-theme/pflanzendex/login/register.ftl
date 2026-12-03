<#import "template.ftl" as layout>
<#import "field.ftl" as field>
<#import "buttons.ftl" as buttons>
<#import "register-commons.ftl" as registerCommons>
<#import "password-validation.ftl" as validator>
<#-- PflanzenDéx (US-QS-32, FX-56). The sign-up page of the v2 theme with five changes.
     Q-158: the form asks only for what the realm's user profile offers on it, and the profile offers the e-mail address (it is the
     user name, registrationEmailAsUsername); the names are not on the form. Each attribute is drawn by our field macro as a text
     field, the e-mail as type "email" (F-0323). The profile of this realm holds no select, radio or text area; a profile that gets
     one needs this page extended.
     F-0323: the return key says "Weiter", and "Fertig" on the last field.
     F-0325: no legend of required fields, no asterisk.
     F-0319: the way back is the same outline button as on the reset page, 12 px under the submit.
     F-0385: the submit shows its progress.
     Script error: the base page always loaded the password script, which looks for the field "password" and failed on the sign-up
     without a password (the password is set after the mail link): the script loads only when the form has the field.
     No reCAPTCHA: it loads its script from a third party, which the sign-in pages never do (P-04, P-05). -->
<@layout.registrationLayout displayMessage=messagesPerField.exists('global'); section>
<!-- template: register.ftl -->

    <#if section = "header">
        <#if messageHeader??>
            ${msg(messageHeader)}
        <#else>
            ${msg("registerTitle")}
        </#if>
    <#elseif section = "form">
        <form id="kc-register-form" class="${properties.kcFormClass!}" action="${url.registrationAction}" method="post" novalidate="novalidate">
            <#if realm.internationalizationEnabled && locale.currentLanguageTag?has_content>
                <input type="hidden" id="locale" name="locale" value="${locale.currentLanguageTag}"/>
            </#if>
            <#-- US-ACC-05 (issue 2077, issue 2765): while the operator needs an invitation code, the page names it before the first field.
                 The line is hidden in the markup and the script below shows it once the API answers invitationOnly true (GET
                 <api>/registration/mode). No answer, a failed answer or no script leaves it hidden. The API address is the theme
                 property pdxApiUrl, or else the web root of the client with /api: the deployment's proxy routes /api to the API. -->
            <#assign pdxApiBase = "">
            <#if (properties.pdxApiUrl!"")?has_content>
                <#assign pdxApiBase = properties.pdxApiUrl?remove_ending("/")>
            <#elseif client?? && (client.baseUrl!"")?has_content>
                <#assign pdxApiBase = client.baseUrl?remove_ending("/") + "/api">
            </#if>
            <p class="instruction" id="pdx-invitation-notice" hidden>${msg("registerInvitationNotice")}</p>
            <#if pdxApiBase?has_content>
                <script>
                    <#outputformat "JavaScript">
                    (function () {
                        var notice = document.getElementById("pdx-invitation-notice");
                        if (!notice || typeof fetch !== "function" || typeof AbortController !== "function") return;
                        var controller = new AbortController();
                        var timer = setTimeout(function () { controller.abort(); }, 5000);
                        fetch(${(pdxApiBase + "/registration/mode")?c}, { credentials: "omit", signal: controller.signal })
                            .then(function (response) { return response.ok ? response.json() : null; })
                            .then(function (body) { if (body && body.invitationOnly === true) notice.hidden = false; })
                            .catch(function () { /* the line stays hidden: the sign-up works without it */ })
                            .then(function () { clearTimeout(timer); });
                    })();
                    </#outputformat>
                </script>
            </#if>
            <#list profile.attributes?filter(a -> a.name != 'locale') as attribute>
                <@field.input name=attribute.name label=advancedMsg(attribute.displayName!'') value=(attribute.value!attribute.defaultValue!'') error=messagesPerField.get(attribute.name)
                    type=(attribute.name == "email")?then("email", "text") autocomplete=attribute.autocomplete!"off" enterkeyhint=(attribute?is_last && !passwordRequired??)?then("done", "next") />
                <#-- The password fields stand under the user name, or under the e-mail address when that is the user name. -->
                <#if passwordRequired?? && (attribute.name == 'username' || (attribute.name == 'email' && realm.registrationEmailAsUsername))>
                    <@field.password name="password" label=msg("password") autocomplete="new-password" enterkeyhint="next" />
                    <@field.password name="password-confirm" label=msg("passwordConfirm") autocomplete="new-password" enterkeyhint="done" />
                </#if>
            </#list>

            <@registerCommons.termsAcceptance/>

            <@buttons.actionGroup>
                <@buttons.button id="kc-submit" label="doRegister" busy="pdxBusyRegister"/>
                <@buttons.buttonLink id="kc-back" href=url.loginUrl label="backToLogin"/>
            </@buttons.actionGroup>
        </form>

        <#if passwordRequired??>
            <@validator.templates/>
            <@validator.script field="password"/>
        </#if>
    </#if>
</@layout.registrationLayout>
