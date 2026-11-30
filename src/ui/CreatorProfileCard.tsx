import { ArrowUpRight, Camera, Globe2, Mail } from 'lucide-react';
import './creator-profile.css';

const links = [
  { text: 'asifsrk4517@gmail.com', label: 'Email Asif at asifsrk4517@gmail.com', href: 'mailto:asifsrk4517@gmail.com', Icon: Mail, external: false },
  { text: '@asif_xrk', label: 'Instagram @asif_xrk', href: 'https://www.instagram.com/asif_xrk/', Icon: Camera, external: true },
  { text: 'About Me', label: 'About Me portfolio', href: 'https://asif4517-git.github.io/', Icon: Globe2, external: true },
];

export function CreatorProfileCard() {
  return (
    <aside className="creator-profile" aria-label="About the Creator">
      <div className="creator-profile__identity">
        <span className="creator-profile__avatar" aria-hidden="true">A</span>
        <div>
          <p className="creator-profile__name">Asif</p>
          <p className="creator-profile__subtitle">Creator · DriveX</p>
        </div>
      </div>
      <ul className="creator-profile__links">
        {links.map(({ text, label, href, Icon, external }) => (
          <li key={text}>
            <a aria-label={label} href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}>
              <span className="creator-profile__icon"><Icon size={14} strokeWidth={1.8} aria-hidden="true" /></span>
              <strong>{text}</strong>
              {external && <ArrowUpRight className="creator-profile__arrow" size={12} aria-hidden="true" />}
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
