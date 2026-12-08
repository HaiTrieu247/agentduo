export default ({ c, link, ext, p, ul }, d) => ({
  title: "Câu hỏi thường gặp",
  description: "Giải đáp về AgentDuo: chi phí, giao diện, hệ thống, chữ ký, mã của bạn, thư mục không có Git, dừng và tiếp tục, ngân sách, câu hỏi từ agent, chế độ team và research.",
  lead: p("Câu trả lời ngắn, mỗi câu kèm liên kết đến trang có chi tiết. Với thông báo lỗi và cách sửa, xem " + link("troubleshooting", "Khắc phục sự cố") + "."),
  sections: [
    {
      id: "cost",
      title: "AgentDuo có miễn phí không? Có kèm Claude hay Codex không?",
      html: `${p("AgentDuo miễn phí và là mã nguồn mở theo giấy phép MIT. Nó không kèm Claude Code, Codex, gói đăng ký hay tín dụng API: nó chạy các CLI bạn đã cài, đăng nhập bằng tài khoản của bạn, và mức dùng của chúng được tính vào gói hoặc khóa của chính bạn.")}
${p("Để xem bạn đã dùng bao nhiêu giới hạn của các gói, mở " + link("docs/accounts-usage", "Account &amp; Usage") + ". Để giới hạn chi phí của một lần gọi Claude, đặt " + c("claude.max_budget_usd") + ".")}`,
    },
    {
      id: "both-clis",
      title: "Tôi có cần cả Claude Code và Codex không?",
      html: `${p("Với thiết lập mặc định thì có: Claude Code lập kế hoạch và xây dựng, Codex kiểm tra kế hoạch và review code, và " + c("/discuss") + " luôn để Codex viết bản tổng hợp cuối. Cả hai CLI phải được cài và đăng nhập.")}
${p("Các khóa " + c("agents") + " có thể cho cùng một CLI làm cả builder lẫn verifier. Khi đó một lượt chạy pipeline chỉ kiểm tra CLI đó, nhưng cuộc trò chuyện và " + c("/discuss") + " vẫn dùng cả hai. " + link("docs/config-reference#agents", "Các khóa agents") + ".")}`,
    },
    {
      id: "which-interface",
      title: "Ứng dụng desktop, terminal hay VS Code: nên dùng cái nào?",
      html: `${ul([
  "<strong>Ứng dụng desktop</strong> nếu bạn muốn một cửa sổ riêng, trò chuyện mà không cần mở thư mục, và không phải cài gì thêm ngoài hai CLI.",
  `<strong>Terminal (${c("duo")})</strong> nếu bạn quen làm việc trong terminal, hoặc muốn chạy pipeline từ script và CI (${c('duo "<task>"')}, mã thoát).`,
  "<strong>Tiện ích VS Code</strong> nếu bạn muốn cuộc trò chuyện cạnh trình soạn thảo và các thay đổi trong trình soạn diff của VS Code.",
])}
${p("Chúng dùng chung cấu hình và các lượt chạy, nên bạn có thể đổi bất cứ lúc nào. " + link("about#interfaces", "Quan hệ giữa các giao diện") + ".")}`,
    },
    {
      id: "platforms",
      title: "Những hệ thống nào được hỗ trợ?",
      html: `${p("Ứng dụng desktop được phát hành cho macOS (Apple silicon và Intel), Windows x64 và Linux x86_64 (AppImage và .deb). Không có bản cho Windows trên Arm hay Linux arm64. " + link("download", "Xem các trình cài đặt") + ".")}
${p("Những gì đã được xác minh được ghi trong repository: các bài kiểm thử của ứng dụng desktop, kiểm thử end-to-end và gói đã giải nén đều đạt trong CI trên cả ba hệ thống, và bản macOS đã được chạy trên máy Mac Apple silicon. Việc cài các gói Windows và Linux, cũng như tự cập nhật từ đầu đến cuối, chưa được xác minh. " + ext(d.site.links.desktopVerification, "VERIFICATION.md") + " liệt kê cái gì đã chạy ở đâu.")}
${p("Lệnh terminal cần Node.js 22.12 trở lên; các bài kiểm thử của nó chạy trong CI trên Windows, macOS và Ubuntu với Node 22 và 24. Tiện ích VS Code hoạt động trong VS Code desktop 1.95 trở lên với thư mục cục bộ; Remote SSH, WSL, container và bản web không được hỗ trợ.")}`,
    },
    {
      id: "signing",
      title: "Vì sao hệ thống cảnh báo khi tôi mở ứng dụng?",
      html: p(`Ứng dụng Mac đã phát hành được ký ad-hoc và chưa notarize, còn trình cài đặt Windows chưa được ký mã, nên Gatekeeper và SmartScreen cảnh báo ở lần đầu. ${link("download#desktop", "Trang tải về")} giải thích cách mở nó và cách kiểm tra checksum của tệp. Việc ký cần chứng chỉ mà dự án chưa có.`),
    },
    {
      id: "your-code",
      title: "AgentDuo có gửi mã của tôi đi đâu không?",
      html: `${p("AgentDuo không có máy chủ và không tự gửi gì cả. Các agent làm việc như vẫn làm: Claude Code và Codex đọc tệp và trao đổi với nhà cung cấp của chúng theo cài đặt riêng. AgentDuo truyền prompt cho chúng qua standard input, đọc đầu ra, và giữ các tệp của lượt chạy trong workspace của bạn.")}
${p("Ứng dụng desktop kết nối GitHub để kiểm tra cập nhật, bạn có thể tắt trong Settings → General, và npm để lấy phiên bản mới nhất của các CLI (chỉ gửi tên gói). Một lượt chạy research tra cứu nguồn trên arXiv, Crossref và doi.org, chỉ gửi mã định danh hoặc tiêu đề. Account &amp; Usage hỏi hai CLI, không hỏi mô hình. " + link("docs/data-diagnostics", "Dữ liệu được lưu ở đâu") + ".")}`,
    },
    {
      id: "changes",
      title: "Nó có thay đổi tệp của tôi hay commit thay tôi không?",
      html: p(`Builder thay đổi các tệp trong working tree của bạn, trong phạm vi cài đặt quyền của chính nó cho phép. AgentDuo không bao giờ commit, push hay deploy: xem lại thay đổi bằng ${c("git diff")} hoặc màn hình diff, rồi tự commit. Nếu có tệp thay đổi trong lúc một agent lập kế hoạch hoặc review, hoặc có gì thay đổi ngoài workspace, bạn sẽ nhận cảnh báo. ${link("docs/permissions", "Quyền")}.`),
    },
    {
      id: "git",
      title: "Tôi có dùng được thư mục không phải repository Git không?",
      html: `${p(`Được. Trò chuyện và ${c("/discuss")} hoàn toàn không cần Git và chạy ở mọi thư mục, kể cả thư mục home. Pipeline cần cài ${c("git")}, vì giữa các vòng nó snapshot các tệp của bạn bằng Git, để verifier đọc đúng diff của mỗi vòng và lượt chạy có thể tiếp tục. Nó không cần repository:`)}
${ul([
  `Trong một repository, các snapshot nằm ngay trong đó, dưới ${c("refs/agentduo/")}; nhánh, index và các thay đổi đã stage của bạn không bị đụng tới.`,
  `Trong thư mục không có repository, chúng nằm trong một bare repository riêng của AgentDuo dưới thư mục dữ liệu của nó (${c("~/.local/share/agentduo/repositories/")} trên macOS và Linux, ${c("%LOCALAPPDATA%\\agentduo\\repositories\\")} trên Windows). Không có gì được tạo trong thư mục của bạn.`,
  `Pipeline từ chối chạy ngay trong thư mục home (hãy mở một thư mục dự án), trong thư mục chứa thư mục dữ liệu của AgentDuo, và trên máy chưa cài ${c("git")}.`,
])}
${p(`${c("duo init")} vẫn đề nghị ${c("git init")}, nhưng lượt chạy không cần nó. Chế độ team cũng hoạt động như vậy và cần Git 2.38 trở lên. ${link("docs/workspace", "Workspace và cửa sổ")}.`)}`,
    },
    {
      id: "stop-resume",
      title: "Tôi có thể dừng một lượt chạy và tiếp tục sau không?",
      html: `${p(`Có. Esc (hoặc Stop) kết thúc bước đang chạy; lượt chạy giữ trạng thái và ${c("/resume")} chạy lại bước đó, cả sau khi khởi động lại và từ giao diện khác. Lượt chạy dừng để hỏi bạn sẽ chờ quyết định của bạn. ${link("docs/decisions-resume", "Quyết định, dừng và tiếp tục")}.`)}
${p(`Mỗi lượt chạy thuộc về cuộc trò chuyện đã bắt đầu nó: ${c("/resume")} ở đó sẽ tiếp tục nó, còn ở cuộc trò chuyện khác thì báo không có gì để tiếp tục. ${c("/resume <run id>")} tiếp tục một lượt chạy từ bất kỳ đâu; ${c("duo resume")} tiếp tục lượt mới nhất của workspace. ${link("docs/concepts#run-conversation", "Lượt chạy thuộc về cuộc trò chuyện của nó")}.`)}`,
    },
    {
      id: "budget",
      title: "Vì sao lượt chạy của tôi dừng với budget_exhausted?",
      html: `${p(`Bạn đã đặt ngân sách cho các lượt chạy, và lượt chạy đã chạm một giới hạn của nó: ${c("limits.max_run_tokens")}, ${c("max_run_cost_usd")}, ${c("max_run_agent_calls")} hoặc ${c("max_run_minutes")} (mặc định đều tắt; trong ứng dụng desktop là thẻ <em>Budget per pipeline run</em>). Lượt chạy không bắt đầu thêm bước hay lần gọi agent nào, giữ lại mọi thứ (kế hoạch, review, tệp của bạn, báo cáo) và chờ bạn:`)}
${ul([
  `<strong>Resume</strong> cho thêm một phần hạn mức cho mỗi giới hạn đã chạm, bằng đúng mức cấu hình đặt, và tiếp tục từ chỗ lượt chạy dừng. Trong CI: ${c("duo resume --decision resume")}.`,
  `<strong>Revise</strong> lập lại kế hoạch với ghi chú của bạn, và cũng nâng các giới hạn đã chạm. <strong>Abort</strong> kết thúc lượt chạy.`,
])}
${p(`Codex không báo chi phí, nên ${c("max_run_cost_usd")} chỉ tính chi phí của Claude; hãy giới hạn Codex bằng token hoặc số lần gọi. Lượt chạy team hoặc research cũng dừng ở các giới hạn đó, và ${c("/resume")} nâng giới hạn nó đã chạm. ${link("docs/decisions-resume#reasons", "Vì sao lượt chạy dừng")}, ${link("docs/config-reference#limits", "các khóa giới hạn")}.`)}`,
    },
    {
      id: "questions",
      title: "Một agent hỏi tôi một câu. Điều đó nghĩa là gì?",
      html: `${p(`Có điều chỉ bạn biết mà sẽ làm thay đổi phạm vi hay kết quả, nên agent hỏi trước khi làm tiếp, sau khi đã tìm trong repository. Chọn một lựa chọn (nhiều lựa chọn nếu câu hỏi cho phép), hoặc viết lời của chính bạn; đi kèm một lựa chọn, lời của bạn là chi tiết của lựa chọn đó. Không có gì được chọn sẵn thay bạn.`)}
${ul([
  "Câu trả lời của bạn là thông tin: nó không bao giờ mở rộng tác vụ, bỏ qua một gate hay một bản review, hay nâng một giới hạn.",
  `Trong một lượt chạy pipeline, câu hỏi bạn để lại sau vẫn là của bạn: lượt chạy chờ với ${c("clarification_required")}, và ${c("/resume")} (hoặc ${c("duo resume --answers <file>")}) hỏi lại. Trong cuộc trò chuyện, để lại câu hỏi của Claude sẽ kết thúc câu trả lời đó.`,
  "Codex không có biểu mẫu: nó hỏi bằng văn bản thường, và bạn trả lời trong tin nhắn tiếp theo.",
])}
${p(link("docs/questions", "Câu hỏi từ agent") + ".")}`,
    },
    {
      id: "team",
      title: "Tôi có thể chạy một team agent không?",
      html: `${p(`Có. ${c("/team <request>")} (hoặc ${c('duo team "<request>"')}, hoặc <em>Team</em> trong menu của ô soạn tin) giao một yêu cầu cho một team trên cả hai CLI, và bạn chỉ nói chuyện với PM của nó. PM thống nhất một bản brief với bạn, một techlead lập kế hoạch các task, và các thành viên xây dựng và kiểm thử chúng trong các Git worktree riêng. Kết quả chỉ đến thư mục của bạn khi bạn chấp nhận, chưa commit, và ${c("/team undo")} lấy nó ra lại.`)}
${p(`Cho đến khi bạn lưu một team của riêng mình (${c("team:")} trong cấu hình, hoặc Settings → Team trong ứng dụng desktop), ${c("/team")} chạy team của AgentDuo: một PM, một techlead, hai dev và một QA. Nó cần Git 2.38 trở lên. ${link("docs/team", "Chế độ team")}.`)}`,
    },
    {
      id: "research",
      title: "Chế độ research dùng để làm gì?",
      html: `${p(`Cho một câu hỏi nghiên cứu: khảo sát những gì đã biết, tìm các khoảng trống, rồi chọn và lập kế hoạch cho những ý tưởng đáng thử. ${c("/research <question>")} giao nó cho một team research, và bạn chỉ nói chuyện với advisor của nó. Các scout tìm kiếm tài liệu, AgentDuo tự tra cứu từng nguồn, một critic trên CLI còn lại kiểm tra từng nhận định, và giai đoạn 1 kết thúc bằng một hồ sơ (dossier) do bạn ký, được ghi vào ${c("research/<slug>/")} trong thư mục của bạn.`)}
${p(`Khi đã có một kế hoạch được đóng băng, bạn có thể đi tiếp sang thí nghiệm (giai đoạn 2) và một bài báo về kết quả của chúng (giai đoạn 3), mỗi giai đoạn chỉ khi bạn đồng ý, và một autopilot có thể chạy chúng thay bạn. ${link("docs/research", "Chế độ research")}.`)}`,
    },
    {
      id: "api-keys",
      title: "Tôi có thể dùng khóa API thay cho gói đăng ký không?",
      html: p(`AgentDuo dùng bất kỳ cách đăng nhập nào mà mỗi CLI có. Nếu Claude Code hoặc Codex được thiết lập với khóa API hoặc nhà cung cấp đám mây, ứng dụng desktop hiện <em>API</em> thay cho email. AgentDuo không bao giờ tự đọc hay lưu khóa.`),
    },
    {
      id: "offline",
      title: "Nó có chạy offline không?",
      html: p("Không. Claude Code và Codex cần kết nối tới nhà cung cấp của chúng để trả lời, nên mỗi lượt trò chuyện và mỗi bước pipeline cũng cần kết nối."),
    },
    {
      id: "affiliation",
      title: "AgentDuo có phải của Anthropic hay OpenAI không?",
      html: p("Không. Đây là một dự án mã nguồn mở độc lập. Claude Code là sản phẩm của Anthropic, Codex là sản phẩm của OpenAI; AgentDuo chạy cả hai như đã cài trên máy bạn."),
    },
    {
      id: "report",
      title: "Làm sao báo lỗi hoặc đề xuất tính năng?",
      html: p(`Mở một issue trên ${ext(d.site.links.issues, "GitHub")}. ${link("docs/contributing#report", "Nên đưa gì vào")} liệt kê những gì hữu ích, và những gì nên bỏ ra (prompt, thông tin xác thực, mã riêng tư).`),
    },
  ],
  related: ["troubleshooting", "learn/prerequisites", "docs/concepts", "docs/team", "docs/research", "download"],
  next: p(link("learn", "Bắt đầu với Học") + " để có phần giới thiệu từng bước."),
});
