const personalDomains = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com",
  "outlook.com", "hotmail.com", "live.com", "msn.com", "aol.com",
  "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com",
]);

export function requiresLinkedinForEmail(email: string): boolean {
  return personalDomains.has(email.trim().toLowerCase().split("@")[1]);
}

const disposableDomains = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com",
  "temp-mail.org", "yopmail.com", "trashmail.com", "dispostable.com",
  "getnada.com", "sharklasers.com", "maildrop.cc", "moakt.com",
]);

export type ProfessionalDetails = {
  firstName: string;
  lastName: string;
  company: string;
  title: string;
  email: string;
  linkedinUrl: string | null;
};

export function isProfessionalProfileComplete(profile: {
  first_name?: string | null; last_name?: string | null; company?: string | null;
  title?: string | null; linkedin_url?: string | null;
} | null): boolean {
  return Boolean(profile && [profile.first_name, profile.last_name, profile.company, profile.title]
    .every((value) => typeof value === "string" && value.trim().length > 0));
}

export function validLinkedinUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || (host !== "linkedin.com" && host !== "www.linkedin.com")) return null;
    if (!/^\/(in|pub)\/[^/]+\/?$/.test(url.pathname)) return null;
    if (url.username || url.password || url.port) return null;
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

export function validateProfessionalDetails(form: FormData, requirePersonalLinkedin = true): { details?: ProfessionalDetails; error?: string } {
  const read = (field: string) => {
    const value = form.get(field);
    return typeof value === "string" ? value.trim() : "";
  };
  const firstName = read("firstName");
  const lastName = read("lastName");
  const company = read("company");
  const title = read("title");
  const email = read("email").toLowerCase();
  const linkedinInput = read("linkedinUrl");
  const domain = email.split("@")[1];

  if (![firstName, lastName, company, title].every((value) => value.length >= 1 && value.length <= 120 && !/[\u0000-\u001f]/.test(value)))
    return { error: "Complete your name, company or organization, and professional title." };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return { error: "Enter a valid email address." };
  if (disposableDomains.has(domain))
    return { error: "Use a lasting email address rather than a temporary inbox." };
  const linkedinUrl = validLinkedinUrl(linkedinInput);
  if (linkedinInput && !linkedinUrl)
    return { error: "Enter a full LinkedIn profile URL beginning with https://www.linkedin.com/in/." };
  if (requirePersonalLinkedin && requiresLinkedinForEmail(email) && !linkedinUrl)
    return { error: "Add your professional LinkedIn profile when using a personal email address." };

  return { details: { firstName, lastName, company, title, email, linkedinUrl } };
}
