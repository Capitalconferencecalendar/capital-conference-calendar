export function profileInitials(profile: { first_name?: string | null; last_name?: string | null } | null) {
  return [profile?.first_name, profile?.last_name]
    .map(name => Array.from(name?.trim().normalize() || "")[0]?.toUpperCase() || "")
    .join("");
}
