import { AudioLines, Check, Headphones, Mic2, Radio, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { Profile } from '../profiles'

interface ProfilesPageProps {
  profiles: Profile[]
  selectedId: string
  onApply: (profile: Profile) => void
  onDelete: (id: string) => void
}

const profileIcons = [Mic2, Radio, Headphones, AudioLines]

const profileCountLabel = (count: number) => {
  const lastTwo = count % 100
  const last = count % 10
  const noun = lastTwo >= 11 && lastTwo <= 14 ? 'профилей' : last === 1 ? 'профиль' : last >= 2 && last <= 4 ? 'профиля' : 'профилей'
  return `${count} ${noun}`
}

export default function ProfilesPage({ profiles, selectedId, onApply, onDelete }: ProfilesPageProps) {
  return (
    <div className="page-shell subpage">
      <div className="page-heading">
        <div>
          <div className="breadcrumb">Настройка звука <span>/</span> Профили</div>
          <h1>Профили</h1>
          <p className="page-description">Готовые цепочки обработки и ваши сохранённые настройки</p>
        </div>
        <div className="profile-count"><SlidersHorizontal size={15} /> {profileCountLabel(profiles.length)}</div>
      </div>

      <div className="profile-intro panel">
        <div className="profile-intro-mark"><AudioLines size={21} strokeWidth={1.6} /></div>
        <div>
          <h2>Один микрофон — разные задачи</h2>
          <p>Выберите профиль, чтобы загрузить его параметры в текущую сигнальную цепь</p>
        </div>
        <span className="profile-intro-note">Изменения применяются сразу</span>
      </div>

      <div className="profile-grid">
        {profiles.map((profile, index) => {
          const Icon = profileIcons[index % profileIcons.length]
          const isSelected = profile.id === selectedId
          return (
            <article className={`profile-card panel ${isSelected ? 'is-selected' : ''}`} key={profile.id}>
              <div className="profile-card-top">
                <div className="profile-card-icon"><Icon size={19} strokeWidth={1.7} /></div>
                {isSelected ? <span className="profile-selected"><Check size={13} /> Активен</span> : profile.custom ? <span className="profile-custom-tag">Свой</span> : null}
              </div>
              <div className="profile-card-copy">
                <h2>{profile.name}</h2>
                <p>{profile.description}</p>
              </div>
              <div className="profile-card-details">
                <span>{profile.settings.lowCutEnabled ? `Срез ${profile.settings.lowCutHz} Hz` : 'Без среза'}</span>
                <span>{profile.settings.compressorEnabled ? `Компрессор ${profile.settings.compressorRatio}:1` : 'Без компрессии'}</span>
              </div>
              <div className="profile-card-actions">
                <button className={`button ${isSelected ? 'button-secondary' : 'button-primary'}`} onClick={() => onApply(profile)} disabled={isSelected}>
                  {isSelected ? 'Выбран' : 'Применить'}
                </button>
                {profile.custom && <button className="icon-button danger-icon" onClick={() => onDelete(profile.id)} aria-label={`Удалить профиль ${profile.name}`} title="Удалить профиль"><Trash2 size={16} /></button>}
              </div>
            </article>
          )
        })}
      </div>

      <div className="profiles-tip">
        <span className="tip-rule" />
        <p>Создайте свой профиль в студии: настройте сигнал и нажмите <strong>«Сохранить профиль»</strong></p>
      </div>
    </div>
  )
}
