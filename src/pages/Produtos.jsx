import { useEffect, useState } from "react";
import { obterCatalogo } from "../lib/catalogo.js";
import Navbar from "../components/Navbar.jsx";
import Footer from "../components/Footer.jsx";
import BackToTop from "../components/BackToTop.jsx";
import ProdutoCard from "../components/ProdutoCard.jsx";

export default function Produtos() {
  const [produtos, setProdutos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [gerandoPDF, setGerandoPDF] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        // Já vem só com os produtos visíveis, em ordem de cadastro
        const { produtos: list } = await obterCatalogo();
        setProdutos(list);
      } catch (err) {
        console.error(err);
        setErro(true);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <>
      <Navbar />

      {/* Page Header */}
      <section
        className="py-16 text-center text-white"
        style={{
          background: "linear-gradient(135deg,#d2691e 0%,#cd853f 100%)",
        }}
      >
        <div className="max-w-6xl mx-auto px-5">
          <h1 className="text-5xl font-bold mb-3">Nossos Produtos</h1>
          <p className="text-xl opacity-90 mb-6">
            Alimentos artesanais de qualidade para você e sua família
          </p>
          <button
            onClick={async () => {
              setGerandoPDF(true);
              try {
                // O gerador de PDF só é baixado quando alguém pede o catálogo
                const { gerarCatalogoPDF } = await import("../utils/gerarPDF.js");
                await gerarCatalogoPDF(produtos);
              } finally {
                setGerandoPDF(false);
              }
            }}
            disabled={gerandoPDF || produtos.length === 0}
            className="inline-flex items-center gap-2 bg-red-800 text-amber-50 px-6 py-3 rounded-full font-semibold text-sm shadow hover:bg-red-500 transition-colors disabled:opacity-50 cursor-pointer border-none"
          >
            <i
              className={`fas ${gerandoPDF ? "fa-spinner fa-spin" : "fa-file-pdf"}`}
            ></i>
            {gerandoPDF ? "Gerando PDF…" : "Baixar Catálogo em PDF"}
          </button>
        </div>
      </section>

      {/* Grid */}
      <section className="py-16 bg-cream">
        <div className="max-w-6xl mx-auto px-5">
          {loading && (
            <div className="text-center py-16 text-dark-brown">
              <i className="fas fa-spinner fa-spin text-4xl block mb-4"></i>
              <p>Carregando produtos...</p>
            </div>
          )}
          {!loading && erro && (
            <p className="text-center text-dark-brown py-16">
              Estamos em manutenção e não conseguimos carregar os produtos agora.
              Tente novamente em alguns minutos ou fale com a gente pelo WhatsApp.
            </p>
          )}
          {!loading && !erro && produtos.length === 0 && (
            <p className="text-center text-dark-brown py-16">
              Nenhum produto disponível no momento.
            </p>
          )}
          {!loading && !erro && produtos.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
              {produtos.map((p) => (
                <ProdutoCard key={p.id} p={p} />
              ))}
            </div>
          )}
        </div>
      </section>

      <Footer />
      <BackToTop />
    </>
  );
}
