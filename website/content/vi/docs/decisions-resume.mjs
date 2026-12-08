export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Quyết định, dừng và resume",
  description: "Khi nào lượt chạy AgentDuo dừng để hỏi bạn; Resume, Revise, Abort và Decide later làm gì với từng lý do; Stop và Esc hoạt động ra sao; và cách resume lượt chạy từ mọi giao diện.",
  lead: p("Lượt chạy dừng theo một trong hai cách: lượt chạy hỏi bạn (" + c("HUMAN_REVIEW") + "), hoặc bạn tự dừng nó. Cách nào thì trạng thái cũng được lưu lại, và lượt chạy sẽ tiếp tục từ đúng bước đang dở."),
  sections: [
    {
      id: "reasons",
      title: "Khi lượt chạy hỏi bạn",
      html: `${p("Mỗi quyết định đều nêu lý do. Với một số lý do, lựa chọn Resume có nhãn riêng, nói rõ nó sẽ làm gì.")}
${table({
  caption: "Các lý do khiến lượt chạy dừng chờ quyết định, và Resume làm gì",
  head: ["Lý do", "Khi nào", "Resume làm gì"],
  rows: [
    [c("clarification_required"), "Builder đặt câu hỏi khi lập kế hoạch, hoặc một câu hỏi của Claude trong một bước bị hoãn, và không ai trả lời", "Không làm gì: câu hỏi cần được trả lời, không phải quyết định. Hãy trả lời các câu hỏi đó (chat hoặc terminal sẽ hỏi lại, hoặc dùng " + c("duo resume --answers <file>") + "); sau đó bước này chạy lại với câu trả lời của bạn. Chỉ Abort mới kết thúc lượt chạy mà không cần câu trả lời. " + link("docs/questions", "Câu hỏi từ agent") + "."],
    [c("max_planning_rounds"), "Đã hết số phiên bản kế hoạch mà chế độ cho phép, nhưng chưa có kế hoạch nào được duyệt", "Triển khai kế hoạch mới nhất, và ghi nhận là bạn đã chấp nhận kế hoạch đó."],
    [c("planning_stalled"), "Bước kiểm tra kế hoạch chặn vì đúng những vấn đề của lần kiểm tra trước, và kế hoạch mới không giải quyết được vấn đề nào", "<em>Implement latest plan</em>: triển khai nguyên kế hoạch mới nhất và ghi nhận là bạn đã chấp nhận nó; các vấn đề vẫn được liệt kê. Còn Revise kèm một ghi chú giải quyết các vấn đề đó thì lập kế hoạch lại từ đầu."],
    [c("requirements_conflict"), "Trước khi viết dòng code nào: bước kiểm tra kế hoạch báo có mâu thuẫn, hoặc kế hoạch để một cổng kiểm tra bắt buộc đang thất bại nằm ngoài phạm vi trong khi " + c("quality_gates.require_tests_pass") + " đang bật", "<em>Implement as planned</em>: triển khai nguyên kế hoạch, chấp nhận mâu thuẫn. Còn Revise kèm một ghi chú giải quyết mâu thuẫn thì lập kế hoạch lại từ đầu."],
    [c("scope_expansion"), "Một kế hoạch đã sửa tiếp nhận một gợi ý của reviewer nằm ngoài tác vụ", "<em>Approve wider scope</em>: duyệt phần kế hoạch thêm vào tác vụ, và verifier kiểm tra kế hoạch đó. Còn Revise kèm ghi chú thì lập kế hoạch lại từ đầu, chẳng hạn để bám đúng tác vụ."],
    [c("plan_ready"), "Kế hoạch đã chốt và " + c("pipeline.plan_approval") + " yêu cầu bạn duyệt (mặc định là ở các lượt chạy deep)", "Bắt đầu triển khai."],
    [c("implementer_blocked"), "Builder báo bị chặn: thiếu thông tin đăng nhập, thiếu tệp hay dịch vụ cần dùng, hoặc có câu hỏi chỉ bạn trả lời được", "<em>Unblock and retry</em>: chạy lại vòng triển khai, nhưng chỉ khi có điều gì đó mới (xem bên dưới)."],
    [c("no_progress"), "Bạn resume một builder đang bị chặn, nhưng mọi thứ builder nhận được đều chưa thay đổi kể từ lúc nó dừng", "<em>Unblock and retry</em>: như trên, sau khi đã có thay đổi."],
    [c("gates_failing"), "Các cổng kiểm tra bắt buộc thất bại nhiều vòng liên tiếp (" + c("limits.max_consecutive_gate_failures") + ")", "Bắt đầu thêm một vòng sửa."],
    [c("critical_finding"), "Verifier báo một phát hiện mức critical (khi bật " + c("quality_gates.stop_on_critical_issue") + ")", "Bắt đầu thêm một vòng sửa."],
    [c("out_of_scope_critical"), "Bản review báo một vấn đề mức critical nằm ngoài phạm vi tác vụ", "<em>Keep the scope</em>: không sửa các vấn đề đó trong lượt chạy này và đi tiếp: sang vòng sửa cho các phát hiện thuộc chính tác vụ, tới " + c("DONE") + " (có nêu tên các vấn đề đó), hoặc sang một lần review khác. Còn Revise kèm ghi chú thì đưa các vấn đề đó vào phạm vi."],
    [c("preexisting_failures"), "Chỉ còn các vấn đề có từ trước tác vụ đang chặn: các cổng kiểm tra bắt buộc đã thất bại trước kế hoạch đầu tiên, và các phát hiện mà verifier đánh dấu là có từ trước", "<em>Accept as pre-existing</em>: chấp nhận các vấn đề đó trong lượt chạy này. Lượt chạy kết thúc ở " + c("DONE") + " và nêu tên chúng; nếu verifier chưa chấp thuận thì verifier review thêm một lần trước."],
    [c("fix_rounds"), "Đã hết số vòng sửa của chế độ mà review vẫn chặn: chưa xong, không có gì được miễn", "Cấp thêm đúng số vòng sửa mà chế độ cho phép, và bắt đầu vòng đầu tiên trong số đó."],
    [c("review_stalled"), "Vòng lặp review lại bế tắc sau khi builder và verifier đã đổi vai cho nhau", "<em>Unblock and retry</em>: bắt đầu thêm một vòng sửa, nhưng chỉ khi có điều gì đó mới (xem bên dưới). Không có gì được miễn: các phát hiện vẫn mở."],
    [c("verification_stale"), "Các tệp hoặc cấu hình cổng kiểm tra cứ thay đổi sau khi các cổng đã chạy hoặc review đã chấp thuận, nên bước kiểm tra cuối không xác nhận được code", "<em>Verify again</em>: kiểm tra lại các tệp ở trạng thái lúc đó: các cổng kiểm tra chạy lại, và code được review lại nếu đã thay đổi. Trước đó, hãy dừng thứ đang liên tục sửa các tệp."],
    [c("budget_exhausted"), "Đã chạm một giới hạn trong ngân sách của lượt chạy (" + c("limits.max_run_*") + ")", "Cấp thêm một hạn mức cho mỗi giới hạn đã chạm, rồi chạy bước mà lượt chạy đã dừng lại trước khi vào. " + link("docs/pipeline#budget", "Ngân sách của lượt chạy") + "."],
    [c("usage_limit"), "Một CLI từ chối lời gọi vì tài khoản đã chạm giới hạn sử dụng; không có gì được thử lại", "Chạy lại bước đó. Hãy resume sau khi giới hạn đã được đặt lại: thông báo dừng có trích lời của CLI, trong đó cho biết khi nào giới hạn được đặt lại."],
    [c("agent_error") + ", " + c("orchestrator_error"), "Một lời gọi agent vẫn thất bại sau các lần thử lại, hoặc AgentDuo gặp lỗi", "Chạy lại bước đã thất bại."],
    [c("max_review_rounds"), "Chỉ có trong lượt chạy của AgentDuo phiên bản cũ", "Bắt đầu thêm một vòng sửa."],
  ],
})}
${h3("something-new", "Khi resume cần có điều gì đó mới")}
${p("Cho builder đang bị chặn chạy lại với đúng những gì nó đã có chỉ lặp lại lời gọi cũ, với cùng chi phí. Vì vậy, sau " + c("implementer_blocked") + ", " + c("no_progress") + " hoặc " + c("review_stalled") + ", Resume chỉ chạy thêm một vòng khi một trong những thứ builder nhận được đã thay đổi kể từ lúc nó dừng:")}
${ul([
  "một ghi chú, gửi kèm quyết định hoặc gửi trong lúc lượt chạy chờ (ghi chú luôn được tính);",
  "các tệp trong workspace;",
  "kế hoạch, hoặc các phát hiện còn mở;",
  "câu trả lời của bạn cho câu hỏi của các agent;",
  "cài đặt của bước triển khai, của AgentDuo hoặc của chính CLI (chẳng hạn một quy tắc trong " + c(".claude/settings.local.json") + ").",
])}
${p("Nếu không có gì mới thì không có gì chạy: lượt chạy tiếp tục chờ (builder bị chặn, với lý do " + c("no_progress") + ") và cho biết nó cần gì. Nếu bạn đã sửa thứ mà AgentDuo không nhìn thấy (thông tin đăng nhập, một dịch vụ, một công cụ), hãy nói rõ trong ghi chú. Lời gọi thất bại (" + c("agent_error") + ") không phải là bị chặn: Resume thử lại lời gọi đó như trước.")}
${h3("accepted", "Những gì Resume chấp nhận")}
${p("Chọn Resume sau " + c("requirements_conflict") + ", " + c("preexisting_failures") + ", " + c("out_of_scope_critical") + " hoặc " + c("scope_expansion") + " nghĩa là bạn chấp nhận: lượt chạy ghi lại sự chấp nhận đó, và " + c("DONE") + " cùng báo cáo sẽ nêu tên những gì bạn đã chấp nhận. Ngoài các trường hợp này, không bao giờ có gì được miễn. Revise thì lập kế hoạch lại từ đầu và xóa những gì bạn đã chấp nhận.")}`,
    },
    {
      id: "answers",
      title: "Câu trả lời của bạn",
      html: `${table({
  caption: "Bốn câu trả lời",
  head: ["Câu trả lời", "Tác dụng"],
  rows: [
    ["Resume", "Tiếp tục như bảng trên mô tả, có thể kèm ghi chú cho các agent. Với lý do có nhãn riêng, lựa chọn này hiện dưới nhãn đó."],
    ["Revise", "Quay lại bước lập kế hoạch với ghi chú của bạn; ghi chú này nên giải quyết điểm bất đồng. Sau " + c("budget_exhausted") + ", Revise cũng nâng các giới hạn đã chạm."],
    ["Abort", "Kết thúc lượt chạy. Các tệp của lượt chạy vẫn còn; working tree giữ nguyên mọi thay đổi đã có."],
    ["Decide later", "Để lượt chạy tiếp tục chờ. Bạn có thể trả lời sau, từ bất kỳ giao diện nào."],
  ],
})}
${ul([
  `<strong>Chat trong terminal và lượt chạy ${c('duo "<task>"')} trong terminal</strong>: menu hiện lý do cùng các lựa chọn Resume (hoặc nhãn riêng của nó), Revise (kèm ghi chú), các mục xem kế hoạch, bản review, phản hồi về kế hoạch và diff stat, Abort, và Decide later. Nhấn ${kbd("Ctrl")}+${kbd("C")} tại menu cũng tương đương Decide later.`,
  "<strong>Ứng dụng desktop và VS Code</strong>: quyết định hiện phía trên ô soạn tin, kèm ô ghi chú. Quyết định vẫn nằm đó khi bạn chuyển sang cuộc trò chuyện khác.",
  `<strong>Chế độ plain</strong> (CI, chạy nền, đầu ra qua pipe): lượt chạy thoát với mã 2. Trả lời bằng ${c("duo resume --decision …")}; với ${c("clarification_required")} thì dùng ${c("duo resume --answers <file>")}.`,
])}
${code(`duo resume --decision resume
duo resume --decision revise --note "Keep the public API; change only the parser"
duo resume 20261031-101500-add-refresh-tokens --decision abort`, { lang: "sh", label: "Terminal" })}
${note(p("Các tệp đang chờ đính kèm không được gửi cùng quyết định. Hãy gửi chúng kèm một tin nhắn trước (tin nhắn này thành ghi chú cho bước tiếp theo của lượt chạy), hoặc chọn Decide later rồi resume kèm ghi chú."))}`,
    },
    {
      id: "stop",
      title: "Stop và Esc",
      html: `${table({
  caption: "Dừng ảnh hưởng thế nào tới từng loại việc",
  head: ["Loại việc", "Khi dừng bằng Esc hoặc Stop", "Sau đó"],
  rows: [
    ["Câu trả lời", "Kết thúc; không phần nào được đưa vào cuộc trò chuyện", "Hỏi lại"],
    ["Cuộc thảo luận", "Kết thúc; không phần nào được đưa vào cuộc trò chuyện", "Hỏi lại"],
    ["Bước pipeline", "Bước kết thúc; lượt chạy được lưu ở trạng thái bị gián đoạn", c("/resume [note]") + " chạy lại bước đó"],
  ],
})}
${ul([
  `Trong lượt chạy pipeline ở terminal (${c('duo "<task>"')}), ${kbd("q")} dừng sau bước hiện tại, còn ${kbd("Ctrl")}+${kbd("C")} dừng ngay. Nhấn ${kbd("Ctrl")}+${kbd("C")} lần nữa sẽ kết thúc tiến trình ngay lập tức, với mã thoát 130.`,
  `Nhấn Enter trên dòng trống chỉ nhắc bạn dùng ${c("/resume")}. Gõ ${c("/pipeline")} khi đang có lượt chạy bị dừng sẽ bắt đầu một lượt chạy mới; lượt chạy đã dừng vẫn giữ id và vẫn resume được.`,
  `Đóng chat, thoát ứng dụng desktop hoặc reload VS Code cũng dừng bước hiện tại theo cách tương tự: các quyết định được hoãn, các yêu cầu cấp quyền chưa trả lời bị từ chối, các câu hỏi được hoãn (${link("docs/questions#interrupted", "chuyện gì xảy ra với chúng")}), khóa được giải phóng, và lượt chạy vẫn resume được.`,
])}`,
    },
    {
      id: "resume",
      title: "Resume một lượt chạy",
      html: `${table({
  caption: "Các cách resume",
  head: ["Ở đâu", "Cách làm"],
  rows: [
    ["Chat", c("/resume") + " tiếp tục lượt chạy đang dừng hoặc đang chờ của cuộc trò chuyện này; " + c("/resume <note>") + " tiếp tục kèm ghi chú; " + c("/resume <run id>") + " chọn một lượt chạy khác, kể cả lượt chạy của một phiên trước"],
    ["Terminal", c("duo resume") + " (lượt chạy gần nhất) hoặc " + c("duo resume <run id>")],
    ["Ứng dụng desktop", "<em>Resumable runs</em> ở thanh bên liệt kê các lượt chạy đang dừng hoặc đang chờ của dự án; bấm một lần để mở cuộc trò chuyện của lượt chạy và resume ngay tại đó"],
    ["VS Code", "<em>Resume This Conversation’s Run</em> trên thanh tiêu đề của tab"],
  ],
})}
${ul([
  `Lượt chạy được dùng chung giữa các giao diện: lượt chạy bắt đầu ở giao diện này có thể resume ở giao diện khác, trong cùng workspace. Mỗi lượt chạy thuộc về cuộc trò chuyện đã khởi tạo nó, và ${c("/resume")} không kèm id không bao giờ chọn lượt chạy của cuộc trò chuyện khác: ${link("docs/workspace#runs", "lượt chạy thuộc về cuộc trò chuyện của nó")}. Lượt chạy cũng thuộc về workspace của nó; resume từ thư mục khác sẽ bị từ chối.`,
  `Lượt chạy được resume vẫn giữ cấu hình lúc bắt đầu (${c("config.json")} của nó). ${c("duo resume --reload-config")} thì dùng ${c("config.yaml")} hiện tại; cài đặt riêng của Claude Code và Codex luôn áp dụng theo trạng thái hiện tại.`,
  `Các cài đặt đổi trong chat có hiệu lực từ lời gọi kế tiếp (model, effort, chế độ quyền, v.v.) cũng áp dụng cho lượt chạy được resume; các cài đặt có hiệu lực từ lượt chạy kế tiếp (${c("agents.*")}, ${c("pipeline.*")}, ${c("limits.*")}) thì không. ${link("docs/configuration#when-it-applies", "Khi nào một thay đổi có hiệu lực")}.`,
])}`,
    },
    {
      id: "conversation-vs-run",
      title: "Tiếp tục cuộc trò chuyện khác với resume lượt chạy",
      html: `${p("Mở lại một cuộc trò chuyện cũ (ở thanh bên của ứng dụng desktop, view Conversations của VS Code hoặc bằng " + c("duo chat <id>") + ") cho phép bạn trò chuyện tiếp: câu hỏi kế tiếp mang theo những gì đã nói. Việc này không khởi động lại công việc nào. Resume thì tiếp tục một lượt chạy pipeline từ bước đã lưu; resume không cần cuộc trò chuyện, cũng không cần các tệp đính kèm gốc, vì lượt chạy đã sao chép chúng.")}`,
    },
  ],
  related: ["docs/pipeline", "docs/questions", "docs/workspace", "docs/cli#resume", "docs/conversations#history"],
});
