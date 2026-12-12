"use client";

import Image from "next/image";
import { useId } from "react";
import { Icon } from "./Icon";
import { formatCount, formatPrice, totalFollowers, type MarketplaceProfile } from "@/content/profiles";

export function ModelCard({
  profile,
  open,
  liked,
  saved,
  onToggleOpen,
  onHoverChange,
  onToggleLike,
  onToggleSave,
}: {
  profile: MarketplaceProfile;
  open: boolean;
  liked: boolean;
  saved: boolean;
  onToggleOpen: () => void;
  /** Mouse hover opens the dropdown. Touch and keyboard still use the toggle button. */
  onHoverChange: (hovered: boolean) => void;
  onToggleLike: () => void;
  onToggleSave: () => void;
}) {
  const panelId = useId();
  const { face, followers, terms } = profile;
  const shortName = `${profile.firstName} ${profile.lastName.charAt(0)}.`;
  const fullName = `${profile.firstName} ${profile.lastName}`;

  return (
    <article
      className="model-card"
      data-open={open}
      onPointerEnter={(event) => event.pointerType === "mouse" && onHoverChange(true)}
      onPointerLeave={(event) => event.pointerType === "mouse" && onHoverChange(false)}
    >
      <div className="model-photo">
        <Image
          src={face.src}
          alt={face.alt}
          width={400}
          height={400}
          sizes="(max-width: 560px) 90vw, (max-width: 1000px) 45vw, 340px"
        />
        <div className="model-photo-actions">
          <button
            type="button"
            className="photo-btn like-btn"
            aria-pressed={liked}
            aria-label={liked ? `Unlike ${fullName}` : `Like ${fullName}`}
            title={liked ? "Unlike" : "Like"}
            onClick={onToggleLike}
          >
            <Icon name="heart" />
          </button>
          <button
            type="button"
            className="photo-btn save-btn"
            aria-pressed={saved}
            aria-label={saved ? `Remove ${fullName} from saved` : `Save ${fullName}`}
            title={saved ? "Saved" : "Save"}
            onClick={onToggleSave}
          >
            <Icon name="bookmark" />
          </button>
        </div>
      </div>

      <div className="model-body">
        <button
          type="button"
          className="model-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggleOpen}
        >
          <span className="model-name">{shortName}</span>
          <span className="model-price">from {formatPrice(terms.priceFromMinor, terms.currency)}</span>
          <span className="model-chevron" aria-hidden="true">
            <Icon name="chevronDown" />
          </span>
        </button>

        <div id={panelId} className="model-panel" data-open={open} role="region" aria-label={`${fullName} details`}>
          <div className="model-panel-inner">
            <span className="chip chip-mist">
              <Icon name="flask" size={14} />
              Fictional profile
            </span>
            <p className="model-fullname">
              {profile.lastName}, {profile.firstName}
            </p>
            <p className="model-meta">
              <span>{profile.age} years</span>
              <span className="profile-meta-dot" aria-hidden="true" />
              <span className="profile-country">
                <Icon name="mapPin" size={16} />
                {profile.country}
              </span>
            </p>
            <div className="profile-followers">
              <p className="profile-total">
                <Icon name="users" size={16} />
                <span>
                  <strong>{formatCount(totalFollowers(followers))}</strong> followers across social media
                </span>
              </p>
              <dl className="profile-platforms">
                <div>
                  <dt>Instagram</dt>
                  <dd>{formatCount(followers.instagram)}</dd>
                </div>
                <div>
                  <dt>TikTok</dt>
                  <dd>{formatCount(followers.tiktok)}</dd>
                </div>
                <div>
                  <dt>YouTube</dt>
                  <dd>{formatCount(followers.youtube)}</dd>
                </div>
              </dl>
            </div>
            <dl className="model-terms">
              <div>
                <dt>Channels</dt>
                <dd>{terms.channels.join(", ")}</dd>
              </div>
              <div>
                <dt>Territory</dt>
                <dd>{terms.territory}</dd>
              </div>
              <div>
                <dt>Term</dt>
                <dd>{terms.term}</dd>
              </div>
            </dl>
          </div>
        </div>

        <a className="btn btn-outline model-cta" href="#available">
          See available models
        </a>
      </div>
    </article>
  );
}
