<#import "field.ftl" as field>
<#import "footer.ftl" as loginFooter>
<#import "theme-resources.ftl" as themeResourceTags>
<#-- PflanzenDéx frame (US-QS-14, "Gewächshaus split"): a drawing and three value lines on the left (a band above the form on a phone), the form on the right. The welcome page of the web app uses the same frame (app/packages/web/src/account/views/auth-frame). The drawing is inline line art, decorative (aria-hidden). -->
<#macro username>
  <#assign label>
    <#if !realm.loginWithEmailAllowed>${msg("username")}<#elseif !realm.registrationEmailAsUsername>${msg("usernameOrEmail")}<#else>${msg("email")}</#if>
  </#assign>
  <@field.group name="username" label=label>
    <div class="${properties.kcInputGroup}">
      <div class="${properties.kcInputGroupItemClass} ${properties.kcFill}">
        <span class="${properties.kcInputClass} ${properties.kcFormReadOnlyClass}">
          <input id="kc-attempted-username" value="${auth.attemptedUsername}" readonly>
        </span>
      </div>
      <div class="${properties.kcInputGroupItemClass}">
        <button id="reset-login" class="${properties.kcFormPasswordVisibilityButtonClass} kc-login-tooltip" type="button"
              aria-label="${msg('restartLoginTooltip')}" onclick="location.href='${url.loginRestartFlowUrl}'">
            <i class="fa-sync-alt fas" aria-hidden="true"></i>
            <span class="kc-tooltip-text">${msg("restartLoginTooltip")}</span>
        </button>
      </div>
    </div>
  </@field.group>
</#macro>

<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html class="${properties.kcHtmlClass!}" lang="${lang}" translate="no"<#if realm.internationalizationEnabled> dir="${(locale.rtl)?then('rtl','ltr')}"</#if>>

<head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <meta name="color-scheme" content="light${darkMode?then(' dark', '')}">
    <#-- The browser bar follows the page (ADR 0017, decision 4). -->
    <meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#0b0b0c" media="(prefers-color-scheme: dark)">
    <#-- interactive-widget=resizes-content: with the keyboard open the window shrinks, so the field in use and the submit stay in
         view (US-QS-32, F-0320, SG-FORM-02); the web app's index.html does the same. -->
    <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
    <#-- The UI is German only, so no browser translation bar covers the page (US-QS-32, Q-44, style guide SG-SYS-04). -->
    <meta name="google" content="notranslate">

    <#if properties.meta?has_content>
        <#list properties.meta?split(' ') as meta>
            <meta name="${meta?split('==')[0]}" content="${meta?split('==')[1]}"/>
        </#list>
    </#if>
    <title>${title!} – PflanzenDéx</title>
    <#if themeResources?? && themeResources.favicons?has_content>
        <@themeResourceTags.renderFavicons themeResources.favicons url.resourcesPath />
    <#else>
        <link rel="icon" href="${url.resourcesPath}/img/favicon.ico" />
        <link rel="icon" type="image/svg+xml" href="${url.resourcesPath}/img/favicon.svg" />
    </#if>
    <#if themeResources?? && themeResources.stylesCommon?has_content>
        <@themeResourceTags.renderStyles themeResources.stylesCommon url.resourcesCommonPath />
    <#elseif properties.stylesCommon?has_content>
        <#list properties.stylesCommon?split(' ') as style>
            <link href="${url.resourcesCommonPath}/${style}" rel="stylesheet" />
        </#list>
    </#if>
    <#if themeResources?? && themeResources.styles?has_content>
        <@themeResourceTags.renderStyles themeResources.styles url.resourcesPath />
    <#elseif properties.styles?has_content>
        <#list properties.styles?split(' ') as style>
            <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
        </#list>
    </#if>
    <script type="importmap">
        {
            "imports": {
                "rfc4648": "${url.resourcesCommonPath}/vendor/rfc4648/rfc4648.js"
            }
        }
    </script>
    <#if darkMode>
      <script type="module" async blocking="render">
          <#outputformat "JavaScript">
          const DARK_MODE_CLASS = ${properties.kcDarkModeClass?c};
          const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

          updateDarkMode(mediaQuery.matches);
          mediaQuery.addEventListener("change", (event) => updateDarkMode(event.matches));

          function updateDarkMode(isEnabled) {
            const { classList } = document.documentElement;

            if (isEnabled) {
              classList.add(DARK_MODE_CLASS);
            } else {
              classList.remove(DARK_MODE_CLASS);
            }
          }
          </#outputformat>
      </script>
    </#if>
    <#if themeResources?? && themeResources.scripts?has_content>
        <@themeResourceTags.renderScripts themeResources.scripts url.resourcesPath "text/javascript" />
    <#elseif properties.scripts?has_content>
        <#list properties.scripts?split(' ') as script>
            <script src="${url.resourcesPath}/${script}" type="text/javascript"></script>
        </#list>
    </#if>
    <#if scripts??>
        <#list scripts as script>
            <script src="${script}" type="text/javascript"></script>
        </#list>
    </#if>
    <script type="module" src="${url.resourcesPath}/js/passwordVisibility.js"></script>
    <script type="module">
        <#outputformat "JavaScript">
        import { startSessionPolling } from ${(url.resourcesPath + "/js/authChecker.js")?c};

        startSessionPolling(
            ${url.ssoLoginInOtherTabsUrl?c}
        );
        </#outputformat>
    </script>
    <script type="module">
        document.addEventListener("click", (event) => {
            const link = event.target.closest("a[data-once-link]");

            if (!link) {
                return;
            }

            if (link.getAttribute("aria-disabled") === "true") {
                event.preventDefault();
                return;
            }

            const { disabledClass } = link.dataset;

            if (disabledClass) {
                link.classList.add(...disabledClass.trim().split(/\s+/));
            }

            link.setAttribute("role", "link");
            link.setAttribute("aria-disabled", "true");
        });
    </script>
    <#if authenticationSession??>
        <script type="module">
             <#outputformat "JavaScript">
            import { checkAuthSession } from ${(url.resourcesPath + "/js/authChecker.js")?c};

            checkAuthSession(
                ${authenticationSession.authSessionIdHash?c}
            );
            </#outputformat>
        </script>
    </#if>
    <script>
      // Workaround for a Firefox bug (Bugzilla 1404468), kept from the v2 theme
      const isFirefox = true;
    </script>
</head>

<body id="keycloak-bg" class="${properties.kcBodyClass!}" data-page-id="login-${pageId}">
<div class="pdx-page">
  <div class="pdx-side" role="region" aria-label="${msg('pdxFrameLabel')}">
    <svg class="pdx-drawing" viewBox="0 0 400 120" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <path d="M24 98 H376" stroke-width="3"/>
      <path d="M60 98 L54 112 M340 98 L346 112"/>
      <path d="M52 66 H128"/>
      <path d="M60 66 L70 98 H110 L120 66"/>
      <path d="M90 66 V30"/>
      <path d="M90 48 C78 46 70 38 70 26 C82 28 90 36 90 48"/>
      <path d="M90 40 C100 38 110 28 110 16 C98 18 90 28 90 40"/>
      <path d="M144 70 H236"/>
      <path d="M150 70 C150 92 162 98 190 98 C218 98 230 92 230 70"/>
      <path d="M190 70 C190 52 178 40 160 36"/>
      <path d="M190 70 C190 50 202 38 222 34"/>
      <path d="M190 58 C198 54 206 56 210 60 C204 64 196 64 190 58"/>
      <path d="M256 56 H324"/>
      <path d="M262 56 V98 H318 V56"/>
      <path d="M290 56 C276 50 270 38 276 26"/>
      <path d="M290 56 C304 50 310 38 304 26"/>
      <path d="M290 56 V24"/>
      <path d="M336 80 H372"/>
      <path d="M342 80 L346 98 H366 L370 80"/>
      <path d="M356 80 V64"/>
      <path d="M356 70 C350 66 346 62 346 56 C352 58 356 64 356 70"/>
      <path d="M356 66 C362 62 366 58 366 52 C360 54 356 60 356 66"/>
    </svg>
    <ul class="pdx-values">
      <li>${msg("pdxValue1")}</li>
      <li>${msg("pdxValue2")}</li>
      <li>${msg("pdxValue3")}</li>
    </ul>
  </div>
  <#-- The band is a tab stop only while it scrolls (US-QS-14, issue 2124): a stop that scrolls nothing does nothing. The
       script watches the band and its drawing and lines, as the welcome page of the web app does (useScrolls in AuthFrame). -->
  <script>
    (function () {
      var band = document.querySelector(".pdx-side");
      if (!band) return;
      function measure() {
        if (band.scrollHeight > band.clientHeight) band.setAttribute("tabindex", "0");
        else band.removeAttribute("tabindex");
      }
      measure();
      // Without ResizeObserver the band is measured once, as in the web app.
      if (typeof ResizeObserver === "undefined") return;
      var observer = new ResizeObserver(measure);
      observer.observe(band);
      for (var i = 0; i < band.children.length; i++) observer.observe(band.children[i]);
    })();
  </script>
  <div class="pdx-content">
    <div class="pdx-card">
      <header id="kc-header" class="pdx-brand">
        <span id="kc-header-wrapper">${kcSanitize(msg("loginTitleHtml",(realm.displayNameHtml!'')))?no_esc}</span>
      </header>
      <main class="pdx-main">
        <h1 class="pdx-title" id="kc-page-title"><#nested "header"></h1>
        <div class="pdx-body">
        <#-- The step that shows the attempted user name (the password step of a split sign-in). No legend of required fields: a required
             field carries no mark (US-QS-32, F-0325). -->
        <#if auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
            <div class="${properties.kcFormClass} ${properties.kcContentWrapperClass}">
              <#nested "show-username">
              <@username />
            </div>
        </#if>

        <#-- App-initiated actions should not see warning messages about the need to complete the action -->
        <#-- during login.                                                                               -->
        <#-- The two normal sign-up steps, confirming the e-mail address and setting the first password, open without the amber box of their
             required action: nothing deviates, and the sentence of the page carries the step (US-QS-32, F-0327, SG-COLOR-04). -->
        <#assign pdxQuietWarning = message?has_content && message.type == 'warning' && (pageId == "login-verify-email" || pageId == "login-update-password")>
        <#-- A realm that uses the e-mail address as the user name (Q-158) has no "Benutzername" for the keeper: two refusals of the sign-in
             speak of the e-mail address instead (SG-COPY-03). -->
        <#assign pdxSummary = message?has_content?then(message.summary, "")>
        <#if realm.registrationEmailAsUsername && message?has_content>
            <#if message.summary == msg("invalidUserMessage")>
                <#assign pdxSummary = msg("pdxInvalidEmailMessage")>
            <#elseif message.summary == msg("missingUsernameMessage")>
                <#assign pdxSummary = msg("pdxMissingEmail")>
            </#if>
        </#if>
        <#if displayMessage && message?has_content && !pdxQuietWarning && (message.type != 'warning' || !isAppInitiatedAction??)>
            <div class="${properties.kcAlertClass!} pf-m-${(message.type = 'error')?then('danger', message.type)}" id="pdx-message"<#if message.type == 'error'> role="alert"</#if>>
                <div class="${properties.kcAlertIconClass!}">
                    <#if message.type = 'success'><span class="${properties.kcFeedbackSuccessIcon!}"></span></#if>
                    <#if message.type = 'warning'><span class="${properties.kcFeedbackWarningIcon!}"></span></#if>
                    <#if message.type = 'error'><span class="${properties.kcFeedbackErrorIcon!}"></span></#if>
                    <#if message.type = 'info'><span class="${properties.kcFeedbackInfoIcon!}"></span></#if>
                </div>
                <span class="${properties.kcAlertTitleClass!} kc-feedback-text">${pdxSummary}</span>
            </div>
        </#if>

        <#-- The reset page explains its button above its field, in one line (US-QS-32, F-0321); the other pages keep their info in the footer. -->
        <#if displayInfo && pageId == "login-reset-password">
            <div id="kc-info" class="pdx-info-above">
                <#nested "info">
            </div>
        </#if>

        <#nested "form">

        <#if auth?has_content && auth.showTryAnotherWayLink()>
          <form id="kc-select-try-another-way-form" action="${url.loginAction}" method="post" novalidate="novalidate">
              <input type="hidden" name="tryAnotherWay" value="on"/>
              <a id="try-another-way" href="javascript:document.forms['kc-select-try-another-way-form'].requestSubmit()"
                  class="${properties.kcButtonSecondaryClass} ${properties.kcButtonBlockClass} ${properties.kcMarginTopClass}">
                    ${msg("doTryAnotherWay")}
              </a>
          </form>
        </#if>

        <#if switchOrganizationEnabled?? && switchOrganizationEnabled>
          <form id="kc-switch-organization-form" action="${url.loginAction}" method="post" novalidate="novalidate">
              <input type="hidden" name="switchOrganization" value="true"/>
              <a id="switch-organization" href="javascript:document.forms['kc-switch-organization-form'].requestSubmit()"
                  class="${properties.kcButtonSecondaryClass} ${properties.kcButtonBlockClass} ${properties.kcMarginTopClass}">
                    ${msg("doSwitchOrganization")}
              </a>
          </form>
        </#if>

          <div class="pdx-footer">
              <#nested "socialProviders">

              <#if displayInfo && pageId != "login-reset-password">
                  <div id="kc-info" class="pdx-info">
                      <#nested "info">
                  </div>
              </#if>
          </div>
        </div>

        <div class="pdx-footer-links">
            <@loginFooter.content/>
        </div>
      </main>
    </div>
  </div>
</div>
<div id="pdx-status" class="pdx-visually-hidden" role="status" aria-live="polite"></div>
<#-- A send turns its button into a spinner with a busy text and cannot be tapped twice (US-QS-32, F-0385, SG-BTN-04). The button names
     its text in data-busy-label (buttons.ftl). A send that a page stops (a mismatch of two passwords) is not busy: its script calls
     preventDefault first. A page restored from the cache (back button) gets its button back. -->
<script>
  (function () {
    var status = document.getElementById("pdx-status");
    function idle(button) {
      var text = button.querySelector(".pdx-button-text");
      var spinner = button.querySelector(".pdx-spinner");
      if (spinner) spinner.remove();
      if (text && button.hasAttribute("data-idle-label")) text.textContent = button.getAttribute("data-idle-label");
      button.removeAttribute("data-idle-label");
      button.disabled = false;
      if (button.form) button.form.removeAttribute("aria-busy");
    }
    document.addEventListener("submit", function (event) {
      if (event.defaultPrevented) return;
      var form = event.target;
      var button = event.submitter || form.querySelector("button[data-busy-label]");
      if (!button || !button.hasAttribute("data-busy-label") || button.disabled) return;
      var text = button.querySelector(".pdx-button-text");
      var label = button.getAttribute("data-busy-label");
      var spinner = document.createElement("span");
      spinner.className = "pdx-spinner";
      spinner.setAttribute("aria-hidden", "true");
      button.setAttribute("data-idle-label", text ? text.textContent : "");
      if (text) text.textContent = label;
      button.insertBefore(spinner, button.firstChild);
      form.setAttribute("aria-busy", "true");
      if (status) status.textContent = label;
      button.disabled = true;
    });
    window.addEventListener("pageshow", function (event) {
      if (!event.persisted) return;
      document.querySelectorAll("button[data-idle-label]").forEach(idle);
      if (status) status.textContent = "";
    });
  })();
</script>
</body>
</html>
</#macro>
