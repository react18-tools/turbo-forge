import { HomeLayout } from "fumadocs-ui/layouts/home";
import { RootProvider } from "fumadocs-ui/provider/next";
import { StaticSearchDialog } from "@/components/static-search-dialog";
import { baseOptions } from "@/lib/layout.shared";

const Layout = ({ children }: LayoutProps<"/">) => (
  <RootProvider search={{ SearchDialog: StaticSearchDialog }}>
    <HomeLayout {...baseOptions()}>{children}</HomeLayout>
  </RootProvider>
);

export default Layout;
