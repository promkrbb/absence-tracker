-- Profile photo: a small square JPEG stored inline as a data URL (≈10 KB).
-- Visible only to the owner and linked friends (existing "profiles: read own or friends" policy).
alter table attendance.profiles add column if not exists avatar text;
alter table attendance.profiles add constraint profiles_avatar_safe check (
  avatar is null or (length(avatar) < 80000 and avatar ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')
);
