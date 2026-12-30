import {
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  Clock,
  Database,
  Download,
  Globe,
  Headphones,
  Home,
  LayoutGrid,
  Link2,
  MapPin,
  Mic,
  User,
} from 'lucide-react'

const p = { size: 15, strokeWidth: 1.75, 'aria-hidden': true as const }

export const DbIcon = ({ className = '' }: { className?: string }) => <Database {...p} className={className} />
export const UserIcon = ({ className = '' }: { className?: string }) => <User {...p} className={className} />
export const MicIcon = ({ className = '', size = 18 }: { className?: string; size?: number }) => <Mic {...p} size={size} className={className} />
export const LinkIcon = ({ className = '' }: { className?: string }) => <Link2 {...p} className={className} />
export const HomeIcon = ({ className = '' }: { className?: string }) => <Home {...p} className={className} />
export const BriefcaseIcon = ({ className = '' }: { className?: string }) => <Briefcase {...p} className={className} />
export const CalendarIcon = ({ className = '' }: { className?: string }) => <Calendar {...p} className={className} />
export const DownloadIcon = ({ className = '' }: { className?: string }) => <Download {...p} className={className} />
export const ClockIcon = ({ className = '' }: { className?: string }) => <Clock {...p} className={className} />
export const BellIcon = ({ className = '' }: { className?: string }) => <Bell {...p} className={className} />
export const MapPinIcon = ({ className = '' }: { className?: string }) => <MapPin {...p} className={className} />
export const HeadphonesIcon = ({ className = '' }: { className?: string }) => <Headphones {...p} className={className} />
export const GlobeIcon = ({ className = '' }: { className?: string }) => <Globe {...p} className={className} />
export const BookIcon = ({ className = '' }: { className?: string }) => <BookOpen {...p} className={className} />
export const GridIcon = ({ className = '' }: { className?: string }) => <LayoutGrid {...p} className={className} />
