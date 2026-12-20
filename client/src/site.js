// Site identity and outbound artist links.
// Leave a URL empty to hide that link. Only real, verified links should be listed.
export const SITE_NAME = 'THE ZONE';
export const SITE_TAGLINE = 'INDEPENDENT SOUND. REAL COMMUNITY.';
export const FEATURED_ARTIST = 'RIPZAN';

export const SOCIAL_LINKS = [
  {key: 'discord', label: 'DISCORD', href: 'https://discord.com/users/342484041519333378'},
  {key: 'spotify', label: 'SPOTIFY', href: 'https://open.spotify.com/artist/5vuNNlhR7JljUL5CPshvk6'},
  {key: 'appleMusic', label: 'APPLE MUSIC', href: 'https://music.apple.com/us/artist/ripzan/1768336747'}
].filter(link => link.href);
