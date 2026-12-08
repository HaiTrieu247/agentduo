export default ({ c, link, code, p, ul, table, steps, note, h3 }) => ({
  title: "Bài báo và review",
  description: "Giai đoạn 3 của research: bài báo LaTeX viết từ kết quả đã kiểm tra, các vòng với critic, và một vòng review hội nghị mô phỏng với người đọc bên ngoài, chair và kế hoạch sửa bài do bạn chọn.",
  lead: p("Giai đoạn 3 viết một bài báo LaTeX về các kết quả bạn chọn. agentduo viết danh mục tài liệu tham khảo và mọi con số từ các sổ của mình, và từ chối bản nháp nào trích dẫn hay nêu điều mà các sổ không có. Một critic review từng phiên bản. Khi thiết lập có nêu venue và team có reviewer, những người đọc bên ngoài sẽ review tiếp phiên bản được giữ, như một hội nghị."),
  sections: [
    {
      id: "gate",
      title: "Cổng vào giai đoạn 3",
      html: `${p("Khi giai đoạn 2 đã kết thúc (" + link("docs/research-experiments#evidence", "giai đoạn 2 kết thúc thế nào") + "), bạn lại được hỏi <em>Next phase</em>: chọn các kết quả mà bài báo sẽ trình bày, hoặc chọn <em>Stop here</em> để lượt chạy dừng lại sau các thí nghiệm.")}
${ul([
  "Mỗi lựa chọn là một thí nghiệm đã có kết luận, chẳng hạn <em>I1 · supported</em> (câu hỏi liệt kê tối đa năm thí nghiệm), kèm các phép so sánh trong brief mà thí nghiệm đó trả lời. Kết quả bị bác bỏ cũng là một kết quả. Thí nghiệm kết thúc mà không có kết luận thì không chọn được.",
  "Nếu bỏ một thí nghiệm ra, các phép so sánh mà nó trả lời sẽ còn mở trong bài báo, và bài báo phải nói rõ điều đó.",
  `Lời bạn viết kèm câu trả lời sẽ được gửi tới advisor. Bạn có thể hoãn câu hỏi này: ${c("/resume")} sẽ hỏi lại, và với lượt chạy đã dừng ở đây thì ${c("/research continue")} cũng hỏi lại.`,
  "Khi autopilot đang bật, autopilot đi tiếp sang bài báo với mọi thí nghiệm đã có kết luận (" + link("docs/research-autopilot", "Autopilot của research") + ").",
])}`,
    },
    {
      id: "setup",
      title: "Thiết lập bài báo",
      html: `${p("Advisor hỏi những gì cần biết (trừ khi lời bạn đã nói rõ), rồi viết thiết lập bài báo. Bạn duyệt thiết lập (<em>Approve</em>: PI viết bài báo) hoặc nói với advisor cần đổi gì (<em>Ask for changes</em>).")}
${table({
  caption: "Một thiết lập bài báo gồm những gì",
  head: ["Phần", "Nội dung"],
  rows: [
    ["Template", "Template của một venue mà bạn chỉ định (một thư mục, hoặc một tệp " + c(".cls") + " của bạn); nếu không có thì dùng " + c("article") + " của LaTeX"],
    ["Ngôn ngữ", "Ngôn ngữ dùng để viết bài báo"],
    ["Số trang", "Giới hạn số trang, hoặc không giới hạn"],
    ["Tác giả", "Ẩn danh, hoặc không ghi tác giả nào. agentduo không bao giờ ghi tên: bạn tự thêm tác giả"],
    ["Biên dịch", "agentduo có biên dịch từng phiên bản trên máy này bằng " + c("latexmk -pdf") + " hay không"],
    ["Venue", "Bộ tiêu chí của vòng review mô phỏng: " + c("neurips-2026") + " (mặc định), " + c("icml-2026") + " hoặc " + c("iclr-2026") + ". Nếu bạn nêu một venue chưa có bộ tiêu chí dựng sẵn, venue đó được ghi lại, và bộ tiêu chí đã chọn được dùng thay cho venue đó"],
    ["Loại đóng góp", "Chỉ với " + c("neurips-2026") + ": loại đóng góp mà bài báo đăng ký, là một trong General, Theory, Use-Inspired, Concept & Feasibility hoặc Negative Results (giả thuyết bị bác bỏ thuộc loại Negative Results)"],
    ["Tài liệu bổ sung", "Các tệp trong dossier mà reviewer mô phỏng nhận kèm bài báo; chỉ gồm những tệp bạn nêu"],
  ],
})}
${p("Trong lúc viết bài báo, mọi thay đổi về template, ngôn ngữ, giới hạn trang hay việc biên dịch đều tạo một phiên bản thiết lập mới, và bạn duyệt lại phiên bản đó.")}`,
    },
    {
      id: "writing",
      title: "Cách viết một phiên bản",
      html: `${p("PI viết tiêu đề, tóm tắt và các mục bằng LaTeX (mỗi mục thuộc một loại: introduction, related work, method, setup, results, discussion, limitations, conclusion hoặc other). PI trỏ tới con số của các lượt chạy và tới tài liệu tham khảo, thay vì tự gõ ra. agentduo viết phần còn lại bao quanh, mỗi phiên bản trong một thư mục riêng, đặt trong thư mục của lượt chạy:")}
${table({
  caption: "Các tệp của một phiên bản",
  head: ["Tệp", "Người viết", "Nội dung"],
  rows: [
    [c("main.tex"), "agentduo, bao quanh các mục của PI", "Document class, các package, tiêu đề, " + c("\\author{Anonymous}") + " hoặc phần tác giả để trống, tóm tắt, các mục và danh mục tài liệu tham khảo"],
    [c("refs.bib"), "agentduo, từ sổ nguồn", "Mỗi nguồn trích dẫn được có một mục, khóa là id của nguồn (" + c("@misc{S12, …}") + "); nguồn nào agentduo không tra cứu được sẽ được đánh dấu “not checked by agentduo”"],
    [c("results.tex"), "agentduo, từ sổ lượt chạy", "Mọi giá trị bài báo được phép nêu, dưới dạng " + c("\\res{<key>}")],
    [c("data/I1.csv"), "agentduo", "Từng lượt chạy làm căn cứ cho kết luận: id, tên, seed và các metric, dùng cho bảng và biểu đồ"],
    ["Các tệp của template", "chép từ template của bạn", "Khi thiết lập có nêu template"],
  ],
})}
${ul([
  `Khi thiết lập yêu cầu, agentduo biên dịch phiên bản bằng ${c("latexmk -pdf")}. Lỗi LaTeX, hoặc PDF vượt giới hạn trang, được trả về cho PI ở lần thử sau. Sau ba lần biên dịch thất bại liên tiếp, các vòng dừng lại và phiên bản tốt nhất tính đến lúc đó được giữ.`,
  `Nếu PATH của máy này không có ${c("latexmk")}, agentduo cảnh báo một lần và ghi LaTeX mà không biên dịch: bạn tự biên dịch.`,
])}
${h3("checks", "Bản nháp phải vượt qua những gì")}
${p("Trước khi bất kỳ agent nào đọc bản nháp, agentduo đối chiếu bản nháp với các sổ. Bản nháp không đạt sẽ bị từ chối, kèm những điểm cần sửa, và PI viết lại.")}
${table({
  caption: "Các bước kiểm tra bản nháp",
  head: ["Mục", "Quy tắc"],
  rows: [
    [c("\\cite{S12}"), "Một nguồn trong sổ nguồn mà agentduo đã tìm thấy hoặc không tra cứu được. Nguồn mà agentduo xác định là không tồn tại, hoặc là một công trình khác với công trình được trích, sẽ bị từ chối"],
    [c("\\res{I1.idea.peak_mb.mean}"), "Một khóa của " + c("results.tex") + ". Trong phần tóm tắt và các mục results, discussion, conclusion, số thập phân hay tỉ lệ phần trăm gõ tay sẽ bị từ chối"],
    [c("\\ev{R12, C3}"), "Trỏ tới bằng chứng và không in ra gì: id trong các sổ (" + c("C") + " nhận định, " + c("S") + " nguồn, " + c("R") + " lượt chạy, " + c("D") + " sai lệch, " + c("Q") + " phép so sánh, " + c("X") + " exposure, " + c("A") + " tài nguyên, " + c("F") + " lần đo bổ sung), hoặc một tệp trong thư mục experiments, chẳng hạn " + c("code:I1/code/train.py")],
    ["Mọi câu", "Trong phần tóm tắt và các mục results, discussion, conclusion, câu nào cũng phải có một " + c("\\cite") + ", " + c("\\res") + " hoặc " + c("\\ev")],
    ["Sai lệch và exposure", "Mỗi sai lệch đều được nhắc tới (" + c("\\ev{D1}") + "), và với mỗi exposure trong các thí nghiệm của bài báo, bài báo nói rõ exposure đó ảnh hưởng tới kết quả thế nào (" + c("\\ev{X1}") + ")"],
    ["Phép so sánh", "Mỗi phép so sánh trong brief đều được trích (" + c("\\ev{Q1}") + ") trong phần tóm tắt hoặc một trong các mục results, discussion, conclusion. Phép so sánh đã có câu trả lời thì được nêu trong một câu trích nó, kèm một giá trị lõi trên test hoặc một kết luận của các thí nghiệm ứng với nó. Phép so sánh còn mở thì bài báo nói rõ là còn mở, và kết luận của bài báo được thu hẹp lại trong những gì đã được trả lời"],
    ["Phần còn lại", "Có một mục results; " + c("\\documentclass") + ", " + c("\\usepackage") + ", " + c("\\author") + ", " + c("\\input") + " và " + c("\\bibliography") + " để agentduo viết; trả lời mọi vấn đề của lần review ngay trước phiên bản này"],
  ],
})}
${p("Nhờ các quy tắc này, mọi nhận định đều truy được nguồn: người đọc " + c("main.tex") + " có thể lần từ mỗi con số tới các lượt chạy đã tạo ra nó, và từ mỗi trích dẫn tới một nguồn mà agentduo đã tra cứu.")}
${h3("values", "Những giá trị bài báo được nêu")}
${p("Mỗi khóa của " + c("results.tex") + " mang theo nguồn gốc, và các bước kiểm tra dựa vào nguồn gốc đó.")}
${table({
  caption: "Các khóa của results.tex",
  head: ["Khóa", "Nguồn gốc", "Có thể làm căn cứ cho"],
  rows: [
    [c("I1.verdict") + ", " + c("I1.seeds") + ", " + c("I1.runs"), "Kết luận của thí nghiệm", "Kết quả, và kết quả đó dựa trên bao nhiêu seed và lượt chạy"],
    [c("I1.<run>.<metric>.mean") + " (hoặc " + c(".median") + "), " + c(".sd") + ", " + c(".n"), "Các lượt chạy lõi trên test", "Các kết luận chính của bài báo"],
    ["Các khóa tương tự cho lượt chạy mở rộng", "Các lượt chạy mở rộng trên test (có từ khi review của chúng đạt)", "Các phân tích thêm, không bao giờ là kết luận chính"],
    [c("dev:I1.v2.<run>.<metric>"), "Quá trình phát triển trên dev", "Cách chọn ra phương pháp, không bao giờ làm căn cứ cho kết luận"],
  ],
})}
${p("Giá trị lấy từ một kết luận thăm dò được gắn nhãn exploratory, và giá trị của thí nghiệm được thêm vào sau vòng review mô phỏng được gắn nhãn là đã thêm sau.")}`,
    },
    {
      id: "rounds",
      title: "Các vòng với critic",
      html: `${p("Một critic chạy trên CLI khác với CLI của PI sẽ review từng phiên bản, mỗi lần trong một session mới, để critic đánh giá chính phiên bản đó chứ không dựa vào trí nhớ về phiên bản trước. Critic chấm soundness, evidence, honesty và clarity từ 1 đến 10, cho một điểm tổng, và liệt kê các vấn đề kèm mức độ nghiêm trọng. Phiên bản kế tiếp của PI trả lời mọi vấn đề.")}
${ul([
  "agentduo giữ một phiên bản khi điểm tổng của nó tăng, hoặc không đổi và không có trục nào thấp hơn.",
  `Các vòng kết thúc khi: phiên bản được giữ không còn vấn đề nào ở mức chặn (${c("quality_gates.blocking_severities")}); một phiên bản không được giữ (phiên bản trước vẫn được giữ); đã đủ ${c("research.limits.max_paper_rounds")} phiên bản (3, hoặc ${c("until_agreed")}: dừng khi hai lần review liên tiếp không làm giảm số vấn đề chặn); hoặc sau ba lần biên dịch thất bại liên tiếp.`,
  `${c("REVIEW.md")} liệt kê điểm của mọi phiên bản, các vấn đề critic nêu, câu trả lời của PI, và cách các vòng kết thúc.`,
])}
${p("Nếu thiết lập không nêu venue hoặc team không có reviewer, bài báo kết thúc tại đây (" + link("docs/research-paper#end", "kết thúc lượt chạy") + ").")}`,
    },
    {
      id: "review",
      title: "Vòng review hội nghị mô phỏng",
      html: `${p("Khi thiết lập đã duyệt có nêu venue và team có ít nhất một " + c("reviewer") + " (team mặc định của agentduo có hai reviewer, mỗi CLI một), phiên bản được giữ sẽ qua một vòng review hội nghị mô phỏng trước khi lượt chạy kết thúc. Đây là agentduo mô phỏng theo bộ tiêu chí mà venue đã công bố, không phải review thật của venue. Nếu không có phiên bản nào qua được các bước kiểm tra của agentduo thì không có bài nộp và cũng không có review.")}
${p("Bài báo được review có một id, " + c("P1") + " (" + c("P2") + " cho bài báo kế tiếp trong cùng lượt chạy). Các id dùng trong review do agentduo đặt: " + c("RC1") + "… cho từng nhận xét trong các bản review, " + c("W1") + "… cho các mục công việc, " + c("E1") + "… cho các lỗi đã xác minh. Mọi câu trả lời trong review đều được kiểm tra để mỗi id được trả lời đúng một lần.")}
${h3("submission", "Reviewer đọc những gì")}
${ul([
  "Bài nộp: bản PDF đã biên dịch của phiên bản được giữ (" + c("paper.pdf") + "), hoặc, nếu phiên bản đó chưa được biên dịch, bản đọc mà agentduo dựng từ LaTeX (" + c("paper.md") + "); và các tài liệu bổ sung mà thiết lập nêu (" + c("supplementary/1-<name>") + "…). Mỗi tệp được liệt kê kèm SHA-256 trong " + c("READER.md") + ".",
  "Không gì khác của lượt chạy: không có " + c("results.tex") + ", " + c("refs.bib") + " hay " + c("data/") + ", không log, không sổ, không brief, không điểm nào của critic.",
  "Mỗi người đọc và chair làm việc trong một lời gọi mới (không giữ hay tiếp tục session nào), trong thư mục riêng nằm trong thư mục của lượt chạy, với một bản sao riêng của bài nộp.",
])}
${p("Reviewer của hội nghị đánh giá những gì bài báo trình bày. Một người đọc đã thấy các sổ hay điểm của critic sẽ đánh giá những gì team biết, và không thể cho bạn biết liệu bài báo có tự thuyết phục được người đọc hay không.")}
${h3("rubrics", "Bộ tiêu chí của các venue")}
${table({
  caption: "Các bộ tiêu chí dựng sẵn",
  head: ["Venue", "Tiêu chí (1 đến 4)", "Khuyến nghị", "Ghi chú mở đầu của chair"],
  rows: [
    [c("neurips-2026"), "Quality, Clarity, Significance, Originality", "1 đến 6: 3 là borderline reject, 4 là borderline accept", "có"],
    [c("icml-2026"), "Soundness, Presentation, Significance, Originality", "1 đến 6: 3 là weak reject, 4 là weak accept", "không"],
    [c("iclr-2026"), "Soundness, Presentation, Contribution (1 đến 4 trong mô phỏng này)", "0, 2, 4, 6, 8, 10: 4 là hơi dưới ngưỡng, 6 là hơi trên ngưỡng", "không"],
  ],
})}
${p("Mỗi reviewer cũng cho điểm độ tin cậy từ 1 đến 5, kèm những gì nó thực sự đã kiểm tra. Bộ tiêu chí được chép vào lượt chạy khi review bắt đầu, nên review được tiếp tục sau khi cập nhật agentduo vẫn dùng bộ tiêu chí lúc bắt đầu.")}
${h3("panel", "Các bước của review")}
${steps([
  ["Đọc", p("Mỗi reviewer đọc độc lập rồi đưa ra: một bản tóm tắt; đánh giá cho từng tiêu chí, kèm chỗ đã kiểm tra; điểm mạnh; điểm yếu; các nhận xét (câu hỏi, vấn đề, gợi ý, hoặc một nhận định không kiểm chứng được; major hoặc minor; cần gì để giải quyết); các công trình liên quan mà nó biết; một khuyến nghị và một độ tin cậy. Lần đọc nào thất bại sẽ bị bỏ ra, kèm cảnh báo; nếu không lần đọc nào thành công, review được đánh dấu là không khả dụng.")],
  ["Ghi chú của chair", p("Chỉ với " + c("neurips-2026") + ": chair (một critic trên CLI khác với CLI của PI) viết một ghi chú ngắn gửi tác giả, nêu những nhận xét mang tính quyết định.")],
  ["Phản hồi của tác giả", p("PI trả lời từng nhận xét theo một trong các dạng: chỉ ra chỗ bài nộp đã trình bày điều đó, làm rõ, thừa nhận lỗi, hứa làm trong công việc sau này (không có kết quả đo), hoặc phản bác. Chỗ được chỉ ra phải nằm trong bài nộp đúng như lúc nộp.")],
  ["Lần đọc cuối", p("Mỗi reviewer đánh dấu từng điểm của chính mình là đã giải quyết, giải quyết một phần hoặc còn mở, dựa trên bài nộp đúng như lúc nộp (một lời hứa có thể thừa nhận vấn đề trong khi nhận định vẫn còn mở), rồi đưa ra khuyến nghị cuối cùng và điều đã khiến khuyến nghị thay đổi.")],
  ["Meta-review của chair", p("Các reviewer đồng ý và bất đồng ở đâu, những nhận xét mang tính quyết định và những nhận xét chưa được giải quyết, và một khuyến nghị mô phỏng, accept hoặc reject, cho phiên bản đã đọc.")],
  ["Phân loại của critic", p("Một critic phân loại mọi nhận xét: đã được giải quyết nhờ phản hồi, bị từ chối (kèm lý do), hoặc cần làm thêm. Phần cần làm thành các mục " + c("W1") + "… (text, literature, code hoặc experiment), mỗi việc được yêu cầu là một mục. Lỗi đã xác minh, tức lỗi ảnh hưởng tới một nhận định khoa học, thành " + c("E1") + "…, kèm nhận định đó, điều cho thấy có lỗi, vị trí của lỗi và những gì phiên bản đã sửa phải thể hiện. Chỉ riêng một lời phản đối của reviewer hay một điểm đánh giá thấp thì chưa phải là lỗi.")],
])}
${p("agentduo ghi " + c("paper/READER.md") + " ngay khi phân loại xong: bài nộp, mọi bản review, phần thảo luận và kết quả phân loại. Sau đó advisor kể cho bạn các reviewer đã nói gì, và agentduo thêm liên kết, các phần việc được đề xuất và các lỗi đã xác minh.")}`,
    },
    {
      id: "revision-plan",
      title: "Kế hoạch sửa bài",
      html: `${p("Sau review, team làm gì là do bạn chọn. Bạn được hỏi <em>Revision</em>; nếu critic không đề xuất phần việc nào, quyết định được ghi lại mà không cần hỏi.")}
${table({
  caption: "Các câu trả lời cho Revision",
  head: ["Câu trả lời", "Kết quả"],
  rows: [
    ["<em>Approve all</em>", "Team làm mọi mục, rồi PI sửa phiên bản đã nộp"],
    ["<em>Choose items</em>", "Các trang, mỗi trang tối đa năm mục (<em>Revision 1/2</em>…, có <em>None on this page</em>), rồi một bản tóm tắt: <em>Confirm selection</em>, <em>Change selection</em> hoặc <em>Skip revision</em>"],
    ["<em>Skip revision</em>", "Giữ nguyên phiên bản đã nộp"],
  ],
})}
${ul([
  "Khi có lỗi đã xác minh, câu hỏi nêu rõ các mục sửa những lỗi đó: nếu bỏ các mục này ra, bài báo sẽ là bản nháp còn vấn đề chưa giải quyết.",
  "Lời bạn viết được gửi tới advisor như một ghi chú và không bao giờ thay đổi lựa chọn; nếu chỉ viết lời mà không chọn, câu hỏi sẽ được hỏi lại.",
  "Autopilot chỉ duyệt kế hoạch (<em>Approve all</em>) khi lúc bật autopilot bạn đã cho phép việc này; nếu không, lượt chạy chờ bạn tại đây (" + link("docs/research-autopilot", "Autopilot của research") + ").",
])}`,
    },
    {
      id: "work",
      title: "Phần việc ngoài văn bản",
      html: `${p("Các mục text được xử lý trong lần viết lại. Các mục đã duyệt còn lại chạy trước, mỗi mục kết thúc với một kết quả được chuyển cho lần viết lại:")}
${table({
  caption: "Các mục công việc ngoài văn bản",
  head: ["Loại", "Những gì chạy", "Kết quả"],
  rows: [
    ["Literature", "Một chủ đề khảo sát riêng, như ở giai đoạn 1: một scout tìm công trình còn thiếu, agentduo tra cứu công trình đó, một critic kiểm tra những gì được viết về nó", "Đã xác minh, hoặc không kiểm chứng được; lần viết lại chỉ trích dẫn những gì đã qua kiểm tra của agentduo"],
    ["Code", "Thí nghiệm được mở lại tại chỗ cần sửa. Với thí nghiệm đã được xác nhận trên test, bạn được hỏi <em>Correction</em> trước (xem bên dưới)", "Lần xác nhận đã sửa và kết luận của nó, kết luận trước đó vẫn được lưu trong hồ sơ; hoặc code được giữ nguyên"],
    ["Experiment", "Một thí nghiệm mới trên kế hoạch của thí nghiệm gốc, đặt tên theo cả hai (" + c("I1-RC5") + "), đi qua các bước của giai đoạn 2: hợp đồng, phát triển, xác nhận, các batch bạn duyệt (" + link("docs/research-experiments", "Thí nghiệm") + ")", "Kết luận của thí nghiệm này, được đưa vào kết quả của bài báo với nhãn đã thêm sau review"],
  ],
})}
${p("Sửa code sau khi kết quả xác nhận của thí nghiệm đã được xem trên test là một sai lệch, nên chỉ bạn mới có quyền cho phép. Câu hỏi <em>Correction</em> có hai lựa chọn: <em>Allow the correction</em> (engineer của thí nghiệm sửa code, xuất phát từ phương pháp đúng như lúc được đánh giá; bạn được hỏi về một batch xác nhận mới; và sai lệch được ghi lại) hoặc <em>Leave the code</em> (kết luận giữ nguyên như đã thẩm định, và lần viết lại thu hẹp nhận định mà lỗi ảnh hưởng tới). Autopilot không bao giờ trả lời câu hỏi này. Thí nghiệm theo luồng cũ được mở lại mà không hỏi, với một batch full mới. Thí nghiệm chưa có kết quả xác nhận thì không có gì để sửa, và lần viết lại nêu rõ hạn chế đó.")}
${h3("exploratory", "Kết luận thăm dò")}
${p("Các reviewer đã đọc kết quả trên các tệp test, nên phần việc xuất phát từ review của họ đã chịu ảnh hưởng của kết quả test: một thí nghiệm thêm vào trên các tệp test của thí nghiệm gốc, hoặc một lần sửa sau khi đã xem test, đều mang một exposure (" + link("docs/research-experiments#deviations", "sai lệch và exposure") + "). Kết luận trên các tệp test mà một exposure bao phủ là kết luận thăm dò: các giá trị của nó ghi rõ điều này, phép so sánh trong brief mà nó lẽ ra trả lời vẫn được coi là chưa có câu trả lời trong bài báo, và bài báo phải nêu exposure đó. Chỉ dữ liệu held-out mới, tách biệt với những gì đã ảnh hưởng tới thay đổi, mới xác nhận được kết quả như vậy một cách độc lập.")}`,
    },
    {
      id: "rewrite",
      title: "Lần viết lại",
      html: `${p("Khi các phần việc đã duyệt đều có kết quả, PI viết lại phiên bản mà các reviewer đã đọc: trả lời mọi nhận xét đã duyệt và dùng kết quả của từng mục công việc. Mỗi phiên bản phải qua cùng các bước kiểm tra và cùng bước biên dịch như trước, và một critic trên CLI khác review phiên bản đó, đồng thời kiểm tra từng lỗi đã xác minh: đã được giải quyết hay vẫn còn mở trong phiên bản đó.")}
${ul([
  "Một phiên bản chỉ đủ điều kiện khi không còn lỗi đã xác minh nào mở trong đó. Phiên bản đủ điều kiện được giữ theo cùng quy tắc như các vòng (điểm tổng tăng, hoặc không đổi và không có trục nào thấp hơn), và phiên bản đủ điều kiện được giữ chính là bản được xuất ra làm bài báo đã sửa. Khi không có lỗi đã xác minh nào, phiên bản mà các reviewer đã đọc là mốc cần vượt qua.",
  `Các phiên bản của lần viết lại được đếm từ lúc bắt đầu viết lại, tối đa ${c("research.limits.max_paper_rounds")} phiên bản (với ${c("until_agreed")}, quá trình dừng khi hai lần review liên tiếp không làm giảm số vấn đề chặn và lỗi còn mở).`,
  "Phiên bản còn lỗi đã xác minh đang mở không bao giờ được xuất ra. Nếu không phiên bản nào giải quyết được mọi lỗi đã xác minh, bài báo giữ nguyên phiên bản mà các reviewer đã đọc, được gọi là bản nháp còn vấn đề chưa giải quyết, kèm tên các lỗi còn mở. Điều này cũng áp dụng khi bạn bỏ qua bước sửa bài trong khi vẫn có lỗi đã xác minh.",
])}`,
    },
    {
      id: "end",
      title: "Kết thúc lượt chạy",
      html: `${p("Khi các vòng, và cả vòng review mô phỏng nếu có, đã kết thúc, agentduo ghi phiên bản được giữ vào dossier, và lượt chạy hoàn tất khi advisor đã đưa ra câu trả lời cuối cùng.")}
${code(`research/<slug>/
  REPORT.md        được viết lại: bài báo, các phiên bản, vòng review, và những gì bạn cần tự kiểm tra
  paper/
    main.tex       cùng refs.bib, results.tex, data/ và các tệp của template
    main.pdf       khi agentduo đã biên dịch nó
    REVIEW.md      các vòng của critic
    READER.md      vòng review mô phỏng, rồi những gì team làm sau đó`, { label: "Những gì giai đoạn 3 để lại trong dossier" })}
${ul([
  c("READER.md") + " có hai phần: hội đồng (bài nộp, các bản review, phần thảo luận, khuyến nghị của chair), sau đó, dưới tiêu đề “After the review: what the team did”, là những gì hội đồng không bao giờ thấy: việc phân loại, quyết định của bạn, các phần việc và bản sửa.",
  c("REPORT.md") + " có thêm tiêu đề và tóm tắt của bài báo, các tệp của bài báo, điểm của từng phiên bản, cách các vòng kết thúc, kết quả của vòng review mô phỏng, và những gì bạn cần tự kiểm tra: mỗi công trình được trích có thật sự nói điều bài báo gán cho nó không (critic đã đọc các công trình này, còn bạn thì chưa), từng con số so với " + c("EXPERIMENTS.md") + ", cách trình bày kết quả bị bác bỏ hoặc inconclusive, bố cục của PDF (hoặc việc bài có biên dịch được không), và tên tác giả, thứ agentduo không bao giờ ghi.",
  "Câu trả lời cuối cùng của advisor có liên kết tới bài báo, " + c("REVIEW.md") + " và " + c("REPORT.md") + ".",
])}
${note(p("Vòng review mô phỏng là một buổi diễn tập. Khuyến nghị của nó cho biết những người đọc theo bộ tiêu chí của venue đã đánh giá bài nộp này thế nào, chứ không cho biết venue có nhận bài hay không."), "note")}`,
    },
    {
      id: "continue",
      title: "Bài báo mới với /research continue",
      html: `${p(c("/research continue") + " trên một lượt chạy đã viết xong bài báo sẽ hỏi lại câu hỏi ở cổng vào bài báo. Các thí nghiệm đã dừng ở giới hạn vòng sửa được hỏi trước, và giờ có thể đi tới kết luận (" + link("docs/research-experiments#continue", "/research continue ở giai đoạn 2") + ").")}
${ul([
  "Khi bạn chọn lại kết quả, bài báo đã viết, cùng " + c("READER.md") + " và " + c("REVIEW.md") + " của nó, được chuyển vào " + c("paper-1/") + " trong dossier (" + c("paper-2/") + "…), còn các bản nháp của nó được chuyển sang cạnh đó, trong thư mục của lượt chạy.",
  "Bạn duyệt lại thiết lập bài báo, hoặc yêu cầu advisor sửa thiết lập (chẳng hạn lần này để tác giả ẩn danh, đổi template, đặt giới hạn trang, đổi ngôn ngữ).",
  "Bài báo mới được review với id " + c("P2") + ".",
  "Nếu autopilot đang bật, autopilot sẽ bị tắt: viết lại bài báo là quyết định của bạn. " + c("/research autopilot on") + " trao lại việc này cho autopilot.",
])}
${code("/research continue")}`,
    },
  ],
  related: ["docs/research", "docs/research-experiments", "docs/research-autopilot"],
});
