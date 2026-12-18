(async () => {
  const panelId = 'job-agent-form-assist';
  const drafts = globalThis.jobAgentFormDrafts ??= new WeakMap();
  const previous = document.getElementById(panelId);
  if (previous) {
    if (previous.dataset.running === 'true') return 'Form review is already running.';
    previous.dispatchEvent(new Event("job-agent-dismiss"));
  }

  const visible = (field) => field.getClientRects().length > 0 &&
    getComputedStyle(field).visibility === 'visible' && !field.closest('[hidden], [inert], [aria-hidden="true"]');
  const customDropdown = '[role="combobox"], [aria-haspopup="listbox"]';
  const controls = 'input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="image"]):not([type="button"]), textarea, select, [role="combobox"], [aria-haspopup="listbox"], [contenteditable="true"]';
  const usable = (field) => visible(field) && !field.matches(':disabled, [readonly], [aria-disabled="true"], [aria-readonly="true"]');
  const modal = [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"], .modal.show')].find(visible);
  const activeForm = document.activeElement?.closest('form');
  const forms = [...(modal || document).querySelectorAll('form')].filter(form =>
    [...form.querySelectorAll(controls)].filter(usable).length >= 2 && form.getAttribute('role') !== 'search');
  const root = activeForm && (!modal || modal.contains(activeForm)) ? activeForm :
    forms.length === 1 ? forms[0] : modal || document;
  if (root === document && forms.length > 1) {
    return 'Click a field in the form you want to fill, then try again.';
  }
  const fields = [...root.querySelectorAll(controls)].filter(field =>
    usable(field) && field.type !== 'search' && !field.closest('[role="search"]'));
  if (!fields.length) return 'No visible form fields found. Open the form directly and retry.';

  const normalize = (value) => String(value ?? '').toLowerCase().replace(/[?*]+/g, '').replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
  const questionKey = value => String(value || '').toLowerCase().trim().replace(/[?*\s]+$/, '').replace(/\s+/g, ' ');
  const labelText = (node) => {
    if (!node) return '';
    const copy = node.cloneNode(true);
    copy.querySelectorAll('input, select, textarea, button, [role="listbox"], [aria-hidden="true"]').forEach(child => child.remove());
    return copy.textContent || '';
  };
  const labelFor = (field) => {
    const ids = field.getAttribute('aria-labelledby')?.trim().split(/\s+/) || [];
    return ([...field.labels || []].map(labelText).join(' ') ||
      ids.map(id => labelText(document.getElementById(id))).filter(Boolean).join(' ') ||
      field.getAttribute('aria-label') || field.placeholder || field.name || field.id || '').trim().slice(0, 300);
  };
  const radioGroup = (field) => fields.filter(other =>
    other.type === 'radio' && other.name && other.name === field.name &&
    other.form === field.form && (field.form || other.closest('fieldset') === field.closest('fieldset')));
  const sensitive = /\b(?:password|passcode|otp|one.time code|pin|credit card|card number|bank|routing number|security code|ssn|social security|passport|aadhaar|date of birth|birth date|visa|sponsor\w*|citizenship|work authori[sz]ation|eligible to work|eligibility|right to work|salary|compensation|criminal|background check|disabilit\w*|medical|health|gender|race|ethnicity|religion|veteran|consent|privacy|terms|agree|certify|signature|declaration|acknowledge|attest|captcha)\b/i;
  const profileName = new Map([
    ['name', 'full_name'], ['full name', 'full_name'], ['legal name', 'full_name'],
    ['first name', 'first_name'], ['given name', 'first_name'],
    ['last name', 'last_name'], ['family name', 'last_name'], ['surname', 'last_name'],
    ['email', 'email'], ['email address', 'email'], ['e mail', 'email'],
    ['phone', 'phone'], ['phone number', 'phone'], ['mobile', 'phone'], ['mobile number', 'phone'], ['tel', 'phone'],
    ['current location', 'current_location'], ['location', 'current_location'],
    ['linkedin', 'linkedin_url'], ['linkedin url', 'linkedin_url'], ['linkedin profile', 'linkedin_url'],
    ['github', 'github_url'], ['github url', 'github_url'], ['github profile', 'github_url'],
    ['portfolio', 'portfolio_url'], ['portfolio url', 'portfolio_url'],
  ]);

  const panel = document.createElement('div');
  panel.id = panelId;
  panel.dataset.running = 'true';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:min(360px,calc(100vw - 32px));';
  const shadow = panel.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    section { color:#19364a;background:#fff;border:1px solid #b5cad8;border-radius:14px;
      box-shadow:0 8px 30px #1234;padding:16px;font:14px/1.4 system-ui,sans-serif;max-height:50vh;overflow:auto }
    header { display:flex;justify-content:space-between;align-items:center;gap:12px }
    button { cursor:pointer;font:inherit;color:#214e83;background:#eef5fa;border:1px solid #c4d7e3;border-radius:6px;padding:5px 8px }
    p { margin:8px 0 }
    ul { padding-left:18px;margin:8px 0 0 }
    li { margin:5px 0;overflow-wrap:anywhere }
    li small { display:block }
    li button + button { margin:4px 0 0 4px }
    li button { text-align:left }
  `;
  const section = document.createElement('section');
  section.setAttribute('aria-label', 'Job Agent form review');
  const header = document.createElement('header');
  const title = document.createElement('strong');
  title.textContent = 'Job Agent form review';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  const summary = document.createElement('p');
  summary.setAttribute('role', 'status');
  summary.textContent = 'Checking visible fields…';
  const review = document.createElement('ul');
  header.append(title, close);
  section.append(header, summary, review);
  shadow.append(style, section);
  document.body.append(panel);

  const highlighted = new Map();
  const reviewItems = new Map();
  const reviewEvents = new AbortController();
  function dismiss() {
    reviewEvents.abort();
    for (const [field, original] of highlighted) field.style.outline = original;
    panel.remove();
  }
  close.addEventListener('click', dismiss);
  panel.addEventListener('job-agent-dismiss', dismiss);
  const flag = (field, label, reason, detail) => {
    if (!panel.isConnected || reviewItems.has(field)) return;
    const li = document.createElement('li');
    reviewItems.set(field, li);
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = `${reason} · ${label || 'Unlabeled field'}`;
    link.addEventListener('click', () => {
      if (!field.isConnected) return;
      field.scrollIntoView({ block: 'center' });
      field.focus({ preventScroll: true });
    });
    if (reason !== 'Edited') {
      if (!highlighted.has(field)) highlighted.set(field, field.style.outline);
      field.style.outline = reason === 'AI draft' ? '2px solid #2768ac' : '2px solid #bf760b';
    }
    li.append(link);
    if (canSave(field, label)) {
      const save = document.createElement('button');
      const feedback = document.createElement('small');
      feedback.setAttribute('role', 'status');
      save.type = 'button';
      save.textContent = 'Save answer for next time';
      save.addEventListener('click', async () => {
        if (!current(field) || promptFor(field) !== label || !(await sameAccount())) {
          feedback.textContent = 'Reopen Fill this form to review this question again.';
          return;
        }
        const answer = readAnswer(field);
        if (!answer) {
          feedback.textContent = 'Enter an answer first.';
          return;
        }
        save.disabled = true;
        try {
          const result = await chrome.runtime.sendMessage({
            type: 'SAVE_FORM_REVIEW_ANSWER', dashboardAccountId: context.accountId, label, answer,
          });
          if (result?.ok) {
            saved.set(questionKey(label), answer);
            feedback.textContent = 'Saved for next time.';
          } else {
            feedback.textContent = result?.error || 'Could not save this answer.';
          }
        } catch {
          feedback.textContent = 'Could not save this answer. Try again.';
        } finally {
          save.disabled = false;
        }
      });
      li.append(save, feedback);
    }
    if (detail) {
      const note = document.createElement('small');
      note.textContent = detail;
      li.append(note);
    }
    review.append(li);
  };

  const startUrl = location.href;
  const context = await chrome.runtime.sendMessage({ type: 'GET_FORM_ASSIST_CONTEXT' }).catch(() => null);
  if (!context?.accountId) {
    summary.textContent = 'Could not load your saved Job Agent profile. Open the extension and try again.';
    panel.dataset.running = 'false';
    return summary.textContent;
  }
  const profile = context.profile || {};
  const names = String(profile.full_name || '').trim().split(/\s+/);
  const values = { ...profile, first_name: names[0], last_name: names.slice(1).join(' ') };
  const saved = new Map();
  for (const entry of context.answers || []) {
    const key = questionKey(entry.label);
    if (key && !saved.has(key)) saved.set(key, entry.answer);
  }
  const sameAccount = async () => {
    const { activeChromeAccount, apState } = await chrome.storage.local.get(['activeChromeAccount', 'apState']);
    return (activeChromeAccount?.id || 'local') === context.accountId &&
      !(apState?.running && apState.tabId === context.tabId);
  };
  const current = (field) => panel.isConnected && location.href === startUrl && field.isConnected && usable(field);
  const linkedOptions = (field) => {
    const links = [field.getAttribute('aria-controls'), field.getAttribute('aria-owns')].filter(Boolean).join(' ');
    return [...new Set(links.split(/\s+/).flatMap(id => {
      const list = document.getElementById(id);
      return list?.matches('[role="listbox"]') ? [...list.querySelectorAll('[role="option"]')] : [];
    }))];
  };
  const optionLabel = (option) => option.getAttribute('aria-label') || option.textContent || '';
  const dropdownValue = (field, raw = false) => {
    const selected = linkedOptions(field).find(option => option.getAttribute('aria-selected') === 'true');
    const rendered = field.getAttribute('aria-valuetext') || field.getAttribute('data-value') ||
      selected && optionLabel(selected) || field.value || (field.matches('input') ? '' : labelText(field));
    const value = normalize(rendered);
    const placeholder = normalize(field.getAttribute('aria-placeholder') || field.getAttribute('data-placeholder') ||
      field.getAttribute('placeholder'));
    return value && value !== placeholder && value !== normalize(labelFor(field)) &&
      !/^(?:(?:please )?(?:select|choose|pick)\b|search\b|--)/.test(value) ? (raw ? String(rendered).trim() : value) : '';
  };
  function matchingOption(options, answer, labelForOption, valueForOption = () => '') {
    const requested = (Array.isArray(answer) ? answer : [answer]).map(normalize).filter(Boolean);
    if (!requested.length) return null;
    const exact = options.filter(option =>
      [labelForOption(option), valueForOption(option)].some(value => requested.includes(normalize(value))));
    if (exact.length) return exact.length === 1 ? exact[0] : null;

    // Ignore spaces in otherwise identical spellings, preserving punctuation such as C# and C++.
    const compact = value => String(value ?? '').toLowerCase().replace(/\s+/g, '');
    const spellings = (Array.isArray(answer) ? answer : [answer]).map(compact).filter(Boolean);
    const near = options.filter(option =>
      [labelForOption(option), valueForOption(option)].some(value => spellings.includes(compact(value))));
    return near.length === 1 ? near[0] : null;
  }

  const tick = () => new Promise(resolve => setTimeout(resolve, 60));
  const fillDropdown = async (field, answer) => {
    if (typeof answer !== 'string' || !normalize(answer) || dropdownValue(field) ||
        field.matches('a, input[type="submit"], button:not([type="button"])')) return false;
    const wasOpen = field.getAttribute('aria-expanded') === 'true';
    if (!wasOpen) field.click();
    try {
      for (let attempt = 0; attempt < 8; attempt++) {
        if (!current(field)) return false;
        const options = linkedOptions(field).filter(option => usable(option) &&
          !option.closest('a, button[type="submit"]') &&
          option.closest('[role="listbox"]')?.getAttribute('aria-multiselectable') !== 'true');
        const match = matchingOption(options, answer, optionLabel);
        if (match) {
          if (!(await sameAccount()) || !current(field) || dropdownValue(field) || !usable(match)) return false;
          const expected = normalize(optionLabel(match));
          match.click();
          for (let check = 0; check < 5; check++) {
            if (current(field) && dropdownValue(field) === expected) return true;
            await tick();
          }
          return false;
        }
        await tick();
      }
      return false;
    } finally {
      if (!wasOpen && current(field) && field.getAttribute('aria-expanded') === 'true') {
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
    }
  };
  const hasValue = (field) => {
    if (field.tagName !== 'SELECT' && field.matches(customDropdown)) return Boolean(dropdownValue(field));
    if (field.type === 'checkbox' || field.type === 'radio') return field.checked;
    if (field.tagName === 'SELECT') return Boolean(field.value && !field.selectedOptions[0]?.disabled);
    return Boolean(String(field.value || (field.isContentEditable ? field.textContent : '') || '').trim());
  };
  const emit = (field) => {
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const textInput = (field) => field.tagName === 'TEXTAREA' ||
    ['text', 'email', 'tel', 'url', 'number', 'date'].includes(field.type);
  const write = (field, answer, group) => {
    if (answer == null || answer === '' || hasValue(field)) return false;
    const answers = (Array.isArray(answer) ? answer : [answer]).map(normalize).filter(Boolean);
    if (!answers.length) return false;
    if (field.type === 'radio') {
      if (group.some(hasValue)) return false;
      const option = group.find(item => usable(item) && answers.includes(normalize(labelFor(item))));
      if (!option) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked').set.call(option, true);
      emit(option);
      return option.checked;
    }
    if (field.type === 'checkbox') {
      if (answer !== true && answers[0] !== 'yes' && answers[0] !== 'true') return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked').set.call(field, true);
      emit(field);
      return field.checked;
    }
    if (field.tagName === 'SELECT') {
      const options = [...field.options].filter(item => !item.disabled && !item.closest('optgroup[disabled]') && item.value);
      const option = matchingOption(options, answer, item => item.text, item => item.value);
      if (!option || field.multiple) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, option.value);
    } else if (textInput(field)) {
      const value = Array.isArray(answer) ? answer.join(', ') : String(answer);
      if (field.maxLength >= 0 && value.length > field.maxLength) return false;
      const prototype = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
    } else {
      return false;
    }
    emit(field);
    return hasValue(field);
  };

  function promptFor(field) {
    if (field.type === 'radio') {
      return field.closest('fieldset')?.querySelector('legend')?.textContent?.trim().slice(0, 300) || field.name;
    }
    return labelFor(field);
  }

  function canSave(field, label) {
    return Boolean(questionKey(label)) && !sensitive.test(`${label} ${field.name} ${field.id} ${field.autocomplete}`) &&
      !/\b(?:salary|relocat\w*|sponsorship|cover letter|company|employer|role|position|this job|this opportunity)\b/i.test(label) &&
      !field.closest('form')?.querySelector('input[type="password"]') &&
      (textInput(field) || field.matches('select:not([multiple]), input[type="radio"], input[type="checkbox"], ' + customDropdown));
  }

  function readAnswer(field) {
    if (field.tagName === 'SELECT') return hasValue(field) ? field.selectedOptions[0]?.text.trim() : '';
    if (field.matches(customDropdown)) return dropdownValue(field, true);
    if (field.type === 'radio') {
      const selected = radioGroup(field).find(option => option.checked);
      return selected ? labelFor(selected) : '';
    }
    if (field.type === 'checkbox') return field.checked ? 'Yes' : '';
    return String(field.value || '').trim();
  }

  function equivalentQuestion(label) {
    const text = questionKey(label).replace(/[’]/g, "'").replace(/^(?:please\s+|kindly\s+)/, '');
    // Keep the subject, qualifiers and word order when removing the prompt wrapper.
    const subject = text.match(/^(?:what is|what's|enter|provide|specify|state)\s+your\s+(.+)$/)?.[1] ||
      text.match(/^your\s+(.+)$/)?.[1] || text;
    const preference = subject.match(/^(?:which|what)\s+(.+?)\s+do you prefer$/)?.[1];
    return preference ? `preferred ${preference}` : subject;
  }

  const helperWords = new Set(['a', 'an', 'and', 'are', 'can', 'do', 'for', 'in', 'is', 'of', 'or',
    'please', 'the', 'to', 'what', 'which', 'would', 'you', 'your']);
  function questionTerms(label) {
    return new Set(normalize(equivalentQuestion(label)).match(/[\p{L}\p{N}]+/gu)?.filter(word => !helperWords.has(word)));
  }

  function findSavedAnswer(field, label) {
    const exact = saved.get(questionKey(label));
    if (exact != null) return { answer: exact };
    if (!canSave(field, label)) return {};

    const variants = [];
    const terms = questionTerms(label);
    const equivalent = equivalentQuestion(label);
    let related = false;
    for (const [question, answer] of saved) {
      if (!canSave(field, question)) continue;
      if (equivalent === equivalentQuestion(question)) {
        variants.push(answer);
        continue;
      }
      const candidate = questionTerms(question);
      const overlap = [...terms].filter(term => candidate.has(term)).length;
      if (overlap >= 2 && overlap / (terms.size + candidate.size - overlap) >= 0.4) related = true;
    }

    if (variants.length && variants.every(answer => JSON.stringify(answer) === JSON.stringify(variants[0]))) {
      return { answer: variants[0] };
    }
    return variants.length || related ? { review: 'Possible saved answer' } : {};
  }

  const trackedFields = new Set(fields);
  function reviewEdit(event) {
    if (!event.isTrusted || panel.dataset.running === 'true' || !panel.isConnected) return;
    let field = event.target;
    if (event.type === 'click') {
      const option = field.closest?.('[role="option"]');
      if (!option) return;
      field = fields.find(control => control.matches(customDropdown) && linkedOptions(control).includes(option));
    }
    if (!field || !trackedFields.has(field) || !current(field)) return;
    const representative = field.type === 'radio' ? radioGroup(field)[0] || field : field;
    const label = promptFor(representative);
    if (canSave(representative, label)) flag(representative, label, 'Edited');
  }
  for (const type of ['input', 'change', 'click']) {
    document.addEventListener(type, reviewEdit, { capture: true, signal: reviewEvents.signal });
  }

  let filled = 0;
  let drafted = 0;
  let missing = 0;
  let draftRequests = 0;
  const handled = new Set();
  for (const field of fields) {
    if (!panel.isConnected) break;
    if (!current(field) || handled.has(field)) continue;
    const group = field.type === 'radio' && field.name ? radioGroup(field) : [field];
    group.forEach(item => handled.add(item));
    const label = promptFor(field);
    if (group.some(hasValue)) {
      if (drafts.has(field) && drafts.get(field) === field.value) {
        drafted++;
        flag(field, label, 'AI draft');
      }
      continue;
    }
    const identity = normalize(label);
    const required = group.some(item => item.required || item.getAttribute('aria-required') === 'true' ||
      item.getAttribute('aria-invalid') === 'true') || /\*\s*$/.test(label);
    const manual = sensitive.test(`${label} ${field.name} ${field.id} ${field.autocomplete}`) ||
      /^(password|file|hidden)$/i.test(field.type) || field.closest('form')?.querySelector('input[type="password"]');
    const narrative = field.tagName === 'TEXTAREA' && /\b(?:cover letter|why|tell us|describe|motivation|interested|qualified|ideal candidate)\b/i.test(label) &&
      /\b(?:job|role|internship|position|experience|skills|company|team|cover letter|yourself|background)\b/i.test(label);
    if (!(await sameAccount())) {
      summary.textContent = 'The account or tab activity changed. Reopen Fill this form to continue.';
      panel.dataset.running = 'false';
      return summary.textContent;
    }
    if (!current(field)) continue;
    const profileKey = profileName.get(identity) || profileName.get(normalize(field.autocomplete));
    const profileAnswer = profileKey ? values[profileKey] : undefined;
    const custom = field.tagName !== 'SELECT' && field.matches(customDropdown);
    const match = manual ? {} : findSavedAnswer(field, label);
    const answerToFill = match.answer ?? profileAnswer;
    const written = !manual && !match.review && (custom
      ? await fillDropdown(field, answerToFill)
      : write(field, answerToFill, group));
    if (written) {
      filled++;
      continue;
    }
    if (match.review || match.answer != null) {
      missing++;
      const detail = (field.tagName === 'SELECT' || custom) && match.answer != null
        ? `Could not select “${[match.answer].flat().join(', ')}” from this dropdown.` : undefined;
      flag(field, label, match.review || 'Saved answer needs review', detail);
      continue;
    }
    let draftDetail;
    if (!manual && narrative && draftRequests < 3 && profile.full_name) {
      draftRequests++;
      summary.textContent = 'Drafting an answer from your profile…';
      const answer = await chrome.runtime.sendMessage({
        type: 'SUGGEST_PENDING_ANSWER', draftForOpenForm: true, dashboardAccountId: context.accountId,
        question: label, platform: 'open_form', maxLength: field.maxLength,
      }).catch(() => ({ ok: false, error: 'The extension could not reach the answer service.' }));
      if (!(await sameAccount())) {
        summary.textContent = 'The account or tab activity changed. Reopen Fill this form to continue.';
        panel.dataset.running = 'false';
        return summary.textContent;
      }
      if (!current(field) || hasValue(field) || labelFor(field) !== label) continue;
      const draft = answer?.ok && typeof answer.answer === 'string' ? answer.answer.trim() : '';
      if (!draft) {
        draftDetail = typeof answer?.error === 'string' ? answer.error.slice(0, 300) : 'The answer service returned no draft.';
      } else if (/needs[ _]review|\bplease confirm\b|\b(?:insufficient|not enough) (?:information|context)\b|\[[^\]]+\]/i.test(draft)) {
        draftDetail = 'The draft needs more verified details. Add relevant experience or skills to your profile, or answer the question yourself.';
      } else if (write(field, draft, group)) {
        drafts.set(field, field.value);
        drafted++;
        flag(field, label, 'AI draft');
        continue;
      } else {
        draftDetail = 'The form would not accept the draft. Check the field limits and enter your answer.';
      }
    } else if (!manual && narrative) {
      draftDetail = profile.full_name ? 'This run reached its AI draft limit. Review this question or fill the form again.' :
        'Add your candidate profile in Job Agent to generate a draft.';
    }
    if (required || narrative || custom || field.type === 'file') {
      missing++;
      flag(field, label, draftDetail ? 'AI draft needs review' : 'Needs review', draftDetail);
    }
  }
  panel.dataset.running = 'false';
  summary.textContent = `${filled} filled · ${drafted} AI draft${drafted === 1 ? '' : 's'} · ${missing} need review`;
  return summary.textContent;
})();
