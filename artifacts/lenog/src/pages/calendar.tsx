import { AccountLayout } from "@/components/account-layout";
import { NoticeBoard } from "@/components/notice-board";
import { SharedCalendar } from "@/components/shared-calendar";
import { canManageAnnouncements } from "@/lib/roles";

export default function CalendarPage() {
  return (
    <AccountLayout eyebrow="Lenog PORTAL" title="Calendar">
      {profile => {
        const canManage = canManageAnnouncements(profile);
        return (
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
            <SharedCalendar canManage={canManage} standalone />
            <NoticeBoard canManage={canManage} />
          </div>
        );
      }}
    </AccountLayout>
  );
}
