
package br.dev.stream.streamid.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Optional;
import java.util.UUID;

@Service
public class Armazenamento {

    private final Path diretorio;

    public Armazenamento(
            @Value("${app.upload.dir:uploads}") String diretorioUploads) {

        this.diretorio = Paths.get(diretorioUploads)
                .toAbsolutePath()
                .normalize();
    }

    // Salva o arquivo
    public String salvar(MultipartFile arquivo) throws IOException {

        Files.createDirectories(diretorio);

        String nomeOriginal = arquivo.getOriginalFilename();

        String extensao = "";

        if (nomeOriginal != null && nomeOriginal.contains(".")) {
            extensao = nomeOriginal.substring(
                    nomeOriginal.lastIndexOf(".")
            );
        }

        String nomeArquivo = UUID.randomUUID() + extensao;

        Path destino = diretorio.resolve(nomeArquivo).normalize();

        if (!destino.startsWith(diretorio)) {
            throw new IOException("Caminho de arquivo inválido.");
        }

        Files.copy(
                arquivo.getInputStream(),
                destino,
                StandardCopyOption.REPLACE_EXISTING
        );

        return nomeArquivo;
    }

    // Carrega o arquivo
    public Optional<Resource> carregar(String nomeArquivo) {

        try {
            Path arquivo = diretorio.resolve(nomeArquivo).normalize();

            if (!arquivo.startsWith(diretorio)
                    || !Files.exists(arquivo)
                    || !Files.isRegularFile(arquivo)) {
                return Optional.empty();
            }

            Resource recurso = new FileSystemResource(arquivo);

            return Optional.of(recurso);

        } catch (Exception e) {
            return Optional.empty();
        }
    }

    // Exclui o arquivo
    public void excluir(String nomeArquivo) {

        try {
            Path arquivo = diretorio.resolve(nomeArquivo).normalize();

            if (!arquivo.startsWith(diretorio)) {
                throw new IllegalArgumentException(
                        "Caminho de arquivo inválido."
                );
            }

            Files.deleteIfExists(arquivo);

        } catch (IOException e) {
            throw new RuntimeException(
                    "Erro ao excluir arquivo.", e
            );
        }
    }
}
