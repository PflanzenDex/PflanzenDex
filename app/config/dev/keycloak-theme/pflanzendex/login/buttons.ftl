<#-- PflanzenDéx (US-QS-32, F-0385): the buttons of the v2 theme, plus a busy state. A button with busy="<message key>" turns into a
     spinner with that text when its form is sent and cannot be tapped twice (the script is in template.ftl). The label stands in a
     span, so the script swaps the text and keeps the button. The macros call each other without the namespace name: the base
     file names its own namespace, which only works when the importing page calls it "buttons". -->
<#macro actionGroup horizontal=false>
  <div class="${properties.kcFormGroupClass}">
    <div class="${properties.kcFormActionGroupClass} <#if horizontal>pf-v5-u-flex-nowrap<#else>pf-v5-u-flex-wrap</#if>">
      <#nested>
    </div>
  </div>
</#macro>

<#macro button label id="" name="" type="primary" fullWidth=true class=[] busy="" extra...>
  <button class="${properties['kcButton' + type?cap_first + 'Class']}<#if fullWidth> ${properties.kcButtonBlockClass}</#if><#list class as c> ${properties[c]}</#list>" name="${name}" id="${id}"
          type="submit"<#if busy?has_content> data-busy-label="${msg(busy)}"</#if> <#list extra as attrName, attrVal>${attrName}="${attrVal}"</#list>>
    <span class="pdx-button-text">${msg(label)}</span>
  </button>
</#macro>

<#macro buttonLink href label id="" class=["kcButtonSecondaryClass", "kcButtonBlockClass"]>
  <a id="${id}" href="${href}" class="<#list class as c>${properties[c]} </#list>">${msg(label)}</a>
</#macro>

<#macro loginButton>
  <@actionGroup>
    <@button id="kc-login" name="login" label="doLogIn" busy="pdxBusySignIn"/>
  </@actionGroup>
</#macro>
