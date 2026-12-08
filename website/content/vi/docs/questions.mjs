export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Câu hỏi từ agent",
  description: "Khi Claude Code, planner, PM của team hay advisor của research hỏi bạn: biểu mẫu, trả lời ngay, để sau hoặc bằng tệp, khi câu hỏi bị gián đoạn, và câu trả lời thay đổi được gì.",
  lead: p("Nếu có điều chỉ bạn biết mà có thể làm thay đổi phạm vi hay kết quả, agent sẽ hỏi bạn trước khi làm tiếp. Agent tìm trong repository trước và chỉ hỏi những gì repository không trả lời được. Task đã rõ thì được lập kế hoạch ngay: không có bước thu thập yêu cầu riêng."),
  sections: [
    {
      id: "who-asks",
      title: "Ai hỏi và hỏi bằng cách nào",
      html: `${table({
  caption: "Câu hỏi đến từ đâu",
  head: ["Ai", "Cách hỏi"],
  rows: [
    ["<strong>Claude, trong một lượt</strong>: câu trả lời trong chat, lượt của " + c("/discuss") + ", mọi bước pipeline do Claude đảm nhận", "Công cụ " + c("AskUserQuestion") + " của chính Claude: tối đa 4 câu hỏi mỗi lần, mỗi câu có 2 đến 6 lựa chọn, chọn một hoặc nhiều, và có chỗ để bạn tự viết. Claude làm tiếp ngay trong lượt đó với câu trả lời của bạn."],
    ["<strong>Builder khi lập kế hoạch</strong> (lượt chạy pipeline, CLI nào cũng vậy)", "Builder kết thúc lượt lập kế hoạch bằng các câu hỏi thay vì kế hoạch. AgentDuo hiện các câu hỏi ngay, trước mọi bước kiểm tra kế hoạch hay dòng code nào, rồi chạy lại bước lập kế hoạch với câu trả lời của bạn. Trong một lượt chạy, builder được hỏi theo cách này tối đa 3 lần; sau đó builder lập kế hoạch dựa trên các giả định và ghi rõ chúng trong kế hoạch."],
    ["<strong>PM của team và advisor của research</strong>", "Cơ chế hỏi riêng của AgentDuo trong " + link("docs/team", "chế độ team") + " và " + link("docs/research", "chế độ research") + "; đây là những thành viên duy nhất trao đổi với bạn. Câu hỏi của họ và các yêu cầu duyệt đều hiện trong cùng một biểu mẫu. Họ cũng có thể hỏi câu hỏi mở, không có lựa chọn."],
    ["<strong>Codex trong chat hoặc trong " + c("/discuss") + "</strong>", "Không có biểu mẫu: " + c("codex exec") + " không hỏi được giữa chừng một lượt, nên Codex hỏi bằng văn bản thường và bạn trả lời trong tin nhắn tiếp theo."],
  ],
})}
${ul([
  "Câu hỏi của builder khi lập kế hoạch không bị coi là một vòng lập kế hoạch thất bại: không thêm phiên bản kế hoạch nào và không bị tính là kế hoạch đình trệ. Mọi lời gọi vẫn được tính vào ngân sách và được đếm.",
  `Trong ${c("/discuss")}, chỉ lượt của Claude mới có biểu mẫu; những gì bạn chọn cũng được chuyển tới Codex ở bước sửa và bước tổng hợp.`,
  "Thành viên của team không bao giờ hỏi bạn: câu hỏi của họ được gửi tới techlead.",
])}`,
    },
    {
      id: "form",
      title: "Biểu mẫu",
      html: `${p("Mỗi câu hỏi được hiện đầy đủ: tiêu đề, nội dung câu hỏi và từng lựa chọn kèm mô tả. Bên dưới có:")}
${ul([
  "<strong>Chọn một</strong>, hoặc <strong>chọn mọi lựa chọn phù hợp</strong> khi câu hỏi cho phép chọn nhiều.",
  "<strong>Lời của bạn</strong>, trong ô bên dưới các lựa chọn. Khi đi kèm một lựa chọn, lời bạn viết là chi tiết cho lựa chọn đó (<em>Only CPU</em>, rồi “32 cores, 128 GB”); khi đứng riêng, đó là một câu trả lời khác. Câu hỏi mở chỉ có ô này. Tối đa 4.000 ký tự.",
  "Không có gì được chọn sẵn thay bạn. <em>Submit answers</em> bị tắt cho đến khi mọi câu hỏi đều có câu trả lời, và biểu mẫu cho biết còn thiếu gì.",
])}
${table({
  caption: "Các nút của biểu mẫu",
  head: ["Nút", "Tác dụng"],
  rows: [
    ["Submit answers", "Gửi câu trả lời của bạn tới agent đã hỏi."],
    ["Answer later", "Hoãn câu hỏi. Hoãn nghĩa là gì thì tùy ai đã hỏi: " + link("docs/questions#interrupted", "xem bên dưới") + "."],
    ["Don’t answer", "Báo cho Claude rằng không có câu trả lời, để Claude làm tiếp mà không cần câu trả lời. Chỉ dùng được cho câu hỏi của Claude khi lời gọi của Claude vẫn đang chờ."],
    ["Hide / Show", "Thu gọn biểu mẫu thành một thanh để bạn đọc cuộc trò chuyện. Không có gì được gửi: câu hỏi vẫn chờ, giữ nguyên những gì bạn đã chọn và đã gõ."],
  ],
})}
${ul([
  `<strong>Ứng dụng desktop và VS Code</strong>: biểu mẫu hiện phía trên ô soạn tin. Trên thanh bên của ứng dụng desktop, cuộc trò chuyện có câu hỏi đang chờ sẽ hiện số câu hỏi.`,
  `<strong>Chat trong terminal</strong>: biểu mẫu thay cho dòng nhập. ${kbd("↑")} ${kbd("↓")} để di chuyển, ${kbd("Enter")} hoặc ${kbd("Space")} để chọn, ${kbd("←")} ${kbd("→")} để chuyển giữa các câu hỏi, ${kbd("Esc")} tương đương Answer later.`,
  `<strong>Chế độ plain trong terminal</strong> (${c("--plain")}): mỗi câu hỏi là một dòng. Trả lời bằng số thứ tự của lựa chọn (nhiều số cách nhau bằng dấu phẩy, nếu câu hỏi cho chọn nhiều), thêm chi tiết sau dấu ${c("|")} (${c("2 | 32 cores")}), hoặc tự viết câu trả lời. Nếu lời bạn viết chỉ là một con số, hãy mở đầu bằng ${c("other:")}. Nhấn Enter mà không gõ gì là trả lời sau.`,
])}
${p("Agent nhận nhãn bạn chọn và lời bạn viết, không bao giờ nhận mô tả của lựa chọn. Các câu hỏi hỏi cùng lúc không phụ thuộc vào nhau: câu nào chỉ có nghĩa với một câu trả lời nhất định (“nếu chạy ở đây thì…”) sẽ được hỏi ở lượt sau của agent.")}`,
    },
    {
      id: "answering",
      title: "Trả lời ngay hoặc để sau",
      html: `${p("Bạn trả lời trong giao diện đang dùng khi câu hỏi hiện ra. Câu hỏi đang chờ được lưu cùng lượt chạy hoặc cuộc trò chuyện ngay khi được hỏi; câu trả lời của bạn cũng được lưu ngay khi bạn trả lời. Mở lại sẽ thấy cả hai.")}
${h3("nobody-answers", "Khi không ai trả lời được")}
${p("Khi chạy trong CI, chạy nền hoặc khi output được pipe sang nơi khác, không ai trả lời được. Lúc đó Claude không được cấp công cụ hỏi, còn câu hỏi của lượt lập kế hoạch được lưu lại: lượt chạy dừng với lý do " + c("clarification_required") + " và mã thoát 2. Không có gì được chọn thay bạn.")}
${code(`duo status                          # các câu hỏi, id của các lựa chọn, và mẫu file câu trả lời
duo resume                          # trong terminal: hỏi lại các câu hỏi đã lưu
duo resume --answers answers.json   # trả lời chúng từ một file`, { lang: "sh", label: "Terminal" })}
${h3("answers-file", "Tệp câu trả lời")}
${p(c("duo status") + " in ra mẫu cho yêu cầu mà lượt chạy đang chờ. Với mọi câu hỏi, điền " + c("options") + " bằng id của lựa chọn và/hoặc " + c("other") + " bằng lời của bạn:")}
${code(`{
  "requestId": "clq-3f9a2c1d7b40",
  "answers": {
    "q1": { "options": ["q1o2"], "other": null },
    "q2": { "options": [], "other": "only the API" }
  }
}`, { lang: "json", label: "answers.json" })}
${ul([
  "Tệp bị từ chối, và lượt chạy tiếp tục chờ, nếu tệp trả lời một yêu cầu khác, nêu lựa chọn mà câu hỏi không có, đưa hai lựa chọn cho câu hỏi chỉ nhận một, hoặc bỏ sót câu hỏi nào đó.",
  `${c("--answers")} và ${c("--decision")} không dùng chung được, và ${c("--note")} không bao giờ được coi là câu trả lời.`,
  `Trong chat, ${c("/resume")} hỏi lại những câu hỏi lượt chạy đang chờ.`,
])}`,
    },
    {
      id: "interrupted",
      title: "Khi câu hỏi bị gián đoạn",
      html: `${p(kbd("Esc") + ", Stop, đóng ứng dụng hoặc terminal, và <em>Answer later</em> đều kết thúc lời gọi Claude đang chờ câu hỏi: AgentDuo không bao giờ giữ lời gọi công cụ chạy tiếp. Điều gì xảy ra sau đó tùy vào nơi Claude đã hỏi.")}
${table({
  caption: "Câu hỏi bị hoãn hoặc bị gián đoạn",
  head: ["Ở đâu", "Điều gì xảy ra"],
  rows: [
    ["Câu trả lời trong chat hoặc " + c("/discuss"), "Câu hỏi được lưu với trạng thái bị gián đoạn, và lượt đó không tự chạy lại: bạn hãy hỏi lại. Những câu trả lời bạn đã đưa trong một lượt mà sau đó thất bại, bị dừng hoặc mất tiến trình vẫn nằm trong cuộc trò chuyện và vẫn đến được cả hai agent."],
    ["Bước pipeline (câu hỏi của Claude)", "Câu hỏi vẫn chờ bạn trả lời. Lượt chạy dừng với " + c("clarification_required") + " và không gọi agent nào; " + c("resume") + " thông thường hay " + c("--decision resume") + " không vượt qua được bước này. Hãy trả lời trong chat (" + c("/resume") + "), trong terminal (" + c("duo resume") + ") hoặc bằng " + c("--answers") + ": khi đó bước này chạy lại, với câu hỏi và câu trả lời của bạn trong prompt. Chỉ " + c("abort") + " mới kết thúc lượt chạy mà không cần câu trả lời."],
    ["Câu hỏi của planner", "Các câu hỏi vẫn được lưu, kể cả qua lần khởi động lại, và được hỏi lại khi bạn tiếp tục lượt chạy."],
    ["PM của team hoặc advisor của research", "Câu hỏi vẫn được lưu cùng lượt chạy, và lượt chạy chờ; " + c("/resume") + " trong cuộc trò chuyện của lượt chạy sẽ hỏi lại."],
  ],
})}
${p("Câu trả lời đưa ra trong một lần thử của lời gọi sẽ đến mọi lần thử sau của chính lời gọi đó, nên lần thử lại không bao giờ bắt bạn trả lời hai lần.")}`,
    },
    {
      id: "effect",
      title: "Câu trả lời làm được gì và không làm được gì",
      html: `${p("Câu trả lời là thông tin. Câu trả lời được gửi tới các agent liên quan, kể cả trong session đang tiếp tục, và được lượt chạy hoặc cuộc trò chuyện lưu lại.")}
${ul([
  "Câu trả lời không bao giờ mở rộng task, bỏ qua một cổng kiểm tra hay một lần review, nâng giới hạn hay ngân sách, hoặc chấp nhận một phát hiện.",
  `Nếu câu trả lời làm thay đổi phạm vi đã thống nhất, agent sẽ nói rõ điều đó thay vì làm theo (builder đang triển khai sẽ báo mình bị chặn). Thay đổi đó đi qua ${c("revise")} và việc bạn duyệt phạm vi rộng hơn, như mọi thay đổi khác: ${link("docs/decisions-resume", "quyết định")}.`,
  "Không có “always allow”: câu hỏi không bao giờ là lời hỏi quyền, và trả lời câu hỏi không cấp quyền cho công cụ nào. " + link("docs/permissions#questions", "Câu hỏi và lời hỏi quyền") + ".",
  `Với builder đã báo bị chặn, câu trả lời bạn đưa ra sau đó được tính là điều mới, giống một ghi chú, nên ${c("resume")} sẽ chạy lại builder.`,
])}`,
    },
    {
      id: "time",
      title: "Thời gian chờ không bị tính",
      html: `${p("Trong lúc câu hỏi chờ bạn, các timeout của agent (" + c("limits.agent_timeout_sec") + ", " + c("limits.agent_idle_timeout_sec") + ") tạm dừng, và thời gian chờ được trừ khỏi số phút của pipeline (" + c("limits.max_run_minutes") + ", " + link("docs/pipeline#budget", "ngân sách của lượt chạy") + "). Nếu một câu hỏi và một lời hỏi quyền cùng chờ một lúc, thời gian chờ chỉ tính một lần.")}`,
    },
    {
      id: "settings",
      title: "Tắt câu hỏi",
      html: `${code("clarification:\n  enabled: false", { lang: "yaml", label: ".agentduo/config.yaml" })}
${ul([
  `${c("clarification.enabled")} mặc định là ${c("true")}. Bạn đặt key này trong tệp cấu hình, hoặc trong ứng dụng desktop tại Settings → Configuration → Workflow roles → <em>Questions from the agents</em>. Thay đổi có hiệu lực từ lời gọi agent kế tiếp.`,
  "Khi tắt, Claude không được cấp công cụ hỏi, và builder lập kế hoạch dựa trên các giả định ghi rõ trong kế hoạch thay vì đặt câu hỏi.",
  `Key này độc lập với ${c("claude.permission_prompts")}: khi bật câu hỏi và đặt lời hỏi quyền là ${c("deny")}, Claude vẫn có biểu mẫu, còn mọi yêu cầu dùng công cụ khác vẫn bị từ chối như trước. AgentDuo không thêm permission mode, quy tắc hay cờ nào cho việc này.`,
])}
${note(p("Các key: " + link("docs/config-reference", "tham chiếu cấu hình") + "."))}`,
    },
  ],
  related: ["docs/decisions-resume", "docs/permissions", "docs/pipeline", "docs/team", "docs/research"],
});
