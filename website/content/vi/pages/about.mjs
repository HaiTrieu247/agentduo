export default ({ c, link, ext, table, p }, d) => ({
  title: "Giới thiệu AgentDuo",
  description: "Vì sao AgentDuo ra đời, cách nó chuyển giao công việc giữa Codex và Claude Code, bên mặc định của từng agent, chế độ team và research, quan hệ giữa ba giao diện và giấy phép.",
  lead: p("AgentDuo là một kênh giữa hai agent lập trình. Nó chạy Codex và Claude Code như đã cài trên máy bạn, chuyển đầu ra có cấu trúc của bên này cho bên kia, và cho bạn thấy cả hai đang làm gì."),
  sections: [
    {
      id: "goal",
      title: "Mục tiêu",
      html: `${p("Một agent lập trình đơn lẻ vừa lập kế hoạch, vừa viết, vừa tự đánh giá công việc của mình. AgentDuo chia những việc đó cho hai agent của hai nhà cung cấp khác nhau, để một kế hoạch có rủi ro được kiểm tra trước khi xây dựng và diff được đọc bởi một agent không phải người viết ra nó.")}
${p("Nó làm vậy mà không thêm một lớp quy tắc riêng. Quyền, sandbox và quy ước vẫn nằm ở nơi bạn đã đặt: trong cấu hình của từng CLI và trong " + c("AGENTS.md") + " hoặc " + c("CLAUDE.md") + " của repository. AgentDuo báo lại những gì các agent đã làm, cảnh báo về thay đổi bất ngờ, và để các quyết định cùng việc commit cho bạn.")}`,
    },
    {
      id: "how-it-works",
      title: "Cách hoạt động",
      html: `${p("AgentDuo khởi động mỗi agent như một tiến trình con: " + c("codex exec") + " cho Codex và " + c("claude -p") + " cho Claude Code, trong thư mục workspace. Nó truyền các cờ mà giao thức cần (đầu ra JSON dạng stream, schema đầu ra cho bước, prompt qua standard input) cùng các đối số bạn cấu hình, và đọc luồng sự kiện của agent để hiển thị công cụ và tin nhắn khi chúng diễn ra.")}
${p("Trong một lượt chạy pipeline, mỗi bước trả lời bằng JSON phải khớp với một schema: kế hoạch, bản kiểm tra kế hoạch, báo cáo triển khai, review. AgentDuo kiểm tra tính hợp lệ, lưu vào thư mục của lượt chạy, rồi chuyển cho bước kế tiếp. Giữa các vòng triển khai, nó snapshot working tree của bạn bằng Git (trong repository của bạn, hoặc trong một repository riêng của nó, bên ngoài thư mục không có repository), để verifier thấy đúng diff của vòng đó.")}
${p("Trong một cuộc trò chuyện không có schema: bạn trò chuyện với cả hai agent, mỗi bên thấy cuộc trò chuyện từ đầu, và " + c("/pipeline") + " chuyển một tác vụ từ cuộc trò chuyện sang quy trình. " + link("docs/concepts", "Cách AgentDuo hoạt động") + " đi vào chi tiết.")}`,
    },
    {
      id: "roles",
      title: "Bên mặc định",
      html: `${table({
        caption: "Mặc định ai làm gì",
        head: ["Bên", "Agent mặc định", "Làm gì"],
        rows: [
          ["Builder", "Claude Code", "Viết kế hoạch: mục tiêu, phạm vi, các bước, tiêu chí chấp nhận, rủi ro và các vùng rủi ro nó chạm tới. Triển khai trong cùng session, sửa kế hoạch khi verifier yêu cầu, và sửa các phát hiện của verifier qua từng vòng."],
          ["Verifier", "Codex", "Kiểm tra kế hoạch với repository khi chế độ yêu cầu, và với tác vụ deep thì trước đó viết một kế hoạch của riêng nó để builder gộp vào. Review diff giữa các snapshot cùng kết quả gate, rồi duyệt hoặc báo các phát hiện theo mức độ nghiêm trọng. Nó không bao giờ review công việc của chính mình."],
        ],
      })}
${p("Mỗi bên có thể giao cho một trong hai CLI bằng " + c("agents.builder") + " và " + c("agents.verifier") + ". Khi một vòng sửa giậm chân tại chỗ, hai bên đổi vai một lần cho phần còn lại của lượt chạy. Trong " + c("/discuss") + ", Codex luôn viết bản tổng hợp cuối. " + link("docs/pipeline#roles", "Builder và verifier") + ".")}`,
    },
    {
      id: "team-and-research",
      title: "Team và research",
      html: `${p("Cùng một ý tưởng, công việc của một agent được agent khác kiểm tra, mở rộng thành cả một team. Hai chế độ chạy bên cạnh pipeline và không thay đổi gì trong nó:")}
${table({
  caption: "Các team agent",
  head: ["Chế độ", "Bạn nói chuyện với", "Làm gì"],
  rows: [
    [link("docs/team", "Team") + " (" + c("/team") + ")", "PM", "Một techlead lập kế hoạch yêu cầu thành các task; worker xây dựng và tester kiểm thử, mỗi người trong một Git worktree riêng bên ngoài thư mục của bạn; senior review. Kết quả chỉ được ghi vào thư mục của bạn khi bạn chấp nhận, chưa commit và có bản sao lưu. Team giữ một " + c("RULES.md") + " ghi những gì nó học được, mà các lượt chạy sau của nó đều đọc."],
    [link("docs/research", "Research") + " (" + c("/research") + ")", "advisor", "Các scout khảo sát tài liệu; AgentDuo tự tra cứu từng nguồn và giữ các sổ (ledger) nguồn và nhận định; các critic trên CLI còn lại kiểm tra chúng. Giai đoạn 1 kết thúc bằng một hồ sơ (dossier) để bạn ký. Thí nghiệm (giai đoạn 2) và một bài báo về kết quả của chúng (giai đoạn 3), được review như ở hội nghị khi bạn nêu một venue, mỗi giai đoạn chỉ bắt đầu khi bạn đồng ý."],
  ],
})}
${p("Mỗi thành viên là một lần gọi Claude Code hoặc Codex như mọi lần gọi khác, với model và effort theo cấp (level) của nó. Ai đảm nhận vai trò nào được đặt trong cấu hình (" + c("team:") + ", " + c("research:") + "), hoặc trong Settings → Team và Settings → Configuration → Research của ứng dụng desktop.")}`,
    },
    {
      id: "interfaces",
      title: "Ba giao diện, một engine",
      html: `${table({
        caption: "Ba giao diện",
        head: ["Giao diện", "Là gì", "Engine chạy trên"],
        rows: [
          ["Ứng dụng desktop (AgentDuo)", "Ứng dụng Electron cho macOS, Windows và Linux: dự án và cuộc trò chuyện ở thanh bên, chat ba bên, bảng kiểm tra, Settings.", "Node.js bên trong Electron; không cần cài Node"],
          [c("duo") + " / " + c("agentduo"), "Gói npm: cuộc trò chuyện trong terminal với màn hình trực tiếp, và các lệnh cho script và CI.", "Node.js 22.12 trở lên của bạn"],
          ["Tiện ích VS Code", "Cuộc trò chuyện dạng tab trình soạn thảo, có màn hình Account &amp; Usage và trình soạn diff của VS Code.", "Node.js 22.12 trở lên của bạn (không dùng Node riêng của VS Code)"],
        ],
      })}
${p("Cả ba đọc cùng một cấu hình (" + c("~/.config/agentduo/config.yaml") + " và " + c(".agentduo/config.yaml") + " của workspace) và lưu các lượt chạy cùng cuộc trò chuyện trong cùng một thư mục runs, được bảo vệ bởi cùng một khóa, mà mỗi cửa sổ chỉ giữ trong lúc công việc của nó đang chạy. Lượt chạy hay cuộc trò chuyện bắt đầu trong terminal có thể tiếp tục trong ứng dụng desktop hoặc VS Code, và ngược lại. " + link("docs/workspace", "Workspace và cửa sổ") + ".")}`,
    },
    {
      id: "what-it-is-not",
      title: "AgentDuo không làm gì",
      html: `<ul>
<li>Nó không kèm Claude Code, Codex, gói đăng ký hay tín dụng API. Bạn tự cài cả hai CLI và đăng nhập bằng tài khoản của mình.</li>
<li>Nó không cấp quyền. Claude Code và Codex tự quyết định được phép làm gì theo cài đặt của chúng; AgentDuo chỉ chuyển các yêu cầu cấp quyền của Claude đến bạn khi có người trả lời được.</li>
<li>Nó không commit, push hay deploy. Các thay đổi của bạn nằm lại trong working tree.</li>
<li>Nó không gửi gì đến máy chủ riêng nào. Các agent trao đổi với nhà cung cấp của chúng như vẫn làm; trang web bạn đang đọc không có công cụ phân tích. Bản thân AgentDuo chỉ ra mạng để tra cứu nguồn của một lượt chạy research (arXiv, Crossref và doi.org, chỉ gửi mã định danh hoặc tiêu đề; OpenAlex chỉ khi có key của bạn), và, trong ứng dụng desktop, để kiểm tra bản cập nhật trên GitHub và phiên bản mới nhất của các CLI trên npm.</li>
</ul>`,
    },
    {
      id: "source-and-license",
      title: "Mã nguồn và giấy phép",
      html: `${p("AgentDuo là mã nguồn mở theo " + ext(d.site.links.license, "giấy phép MIT") + ". Mã nguồn của cả ba giao diện nằm trong một repository: " + ext(d.site.links.github, "github.com/HaiTrieu247/agentduo") + ". Hãy báo vấn đề tại " + ext(d.site.links.issues, "trang issue") + "; " + link("docs/contributing", "Build và đóng góp") + " giải thích cách build từ mã nguồn và gửi thay đổi.")}
${p("AgentDuo là một dự án độc lập và không liên kết với Anthropic hay OpenAI. Claude Code và Codex là sản phẩm và nhãn hiệu của họ.")}`,
    },
  ],
  related: ["docs/concepts", "docs/team", "docs/research", "download", "releases", "docs/contributing"],
  next: p(link("learn", "Học AgentDuo") + ": cài đặt và chạy tác vụ đầu tiên, từng bước một."),
});
