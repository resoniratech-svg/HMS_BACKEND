const VAR_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;
// {{#name}}…{{/name}} renders when name is filled (once, or once per item of an array);
// {{^name}}…{{/name}} renders when name is empty. Used by print templates for optional sections,
// table rows and the plain-paper / pre-printed letterhead modes (section 7).
const SECTION_PATTERN = /\{\{([#^])\s*(\w+)\s*\}\}([\s\S]*?)\{\{\/\s*\2\s*\}\}/g;

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export type TemplateValues = Record<string, unknown>;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

function isFilled(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  if (v === null || v === undefined || v === false) return false;
  const s = String(v).trim();
  return s !== '' && s !== 'false' && s !== '0';
}

/**
 * Replaces {{key}} with values. Unknown keys are left as written.
 * With escape: true (HTML email and print bodies) values are HTML-escaped, so text such as a
 * hospital's ticket message can never inject markup into an email.
 */
export function renderTemplate(template: string, variables: TemplateValues, options: { escape?: boolean } = {}): string {
  const withSections = template.replace(SECTION_PATTERN, (_m, kind: string, key: string, inner: string) => {
    const value = has(variables, key) ? variables[key] : undefined;
    if (kind === '^') return isFilled(value) ? '' : renderTemplate(inner, variables, options);
    if (!isFilled(value)) return '';
    if (Array.isArray(value)) {
      return value.map((item) => renderTemplate(inner, {
        ...variables, ...(item && typeof item === 'object' ? item as TemplateValues : { '.': item }),
      }, options)).join('');
    }
    return renderTemplate(inner, variables, options);
  });
  return withSections.replace(VAR_PATTERN, (match, key: string) => {
    if (!has(variables, key)) return match;
    const raw = variables[key];
    const value = raw === null || raw === undefined ? '' : typeof raw === 'object' ? '' : String(raw);
    return options.escape ? escapeHtml(value) : value;
  });
}

/** All variable names used in a template, including section names */
export function extractVariables(template: string): string[] {
  const vars = new Set<string>();
  for (const match of template.matchAll(/\{\{\s*[#^/]?\s*(\w+)\s*\}\}/g)) vars.add(match[1]);
  return Array.from(vars);
}

/** Variables used in the template that are not declared */
export function validateTemplateVariables(body: string, declaredVariables: string[]): string[] {
  return extractVariables(body).filter((v) => !declaredVariables.includes(v));
}
